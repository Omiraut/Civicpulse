import { sql } from 'drizzle-orm';
import { pilot } from './directory';
import { db, type Transaction } from './db';
import { parsePilot, type PilotCatalog } from './pilot-catalog';
import { sha256 } from './security';
import { AppError } from './workflow';

export async function getActivePilot(executor: Transaction | typeof db = db): Promise<PilotCatalog> {
  const [active] = await executor.execute<{ catalog: PilotCatalog }>(sql`
    SELECT r.catalog FROM pilot_catalog_state s JOIN pilot_catalog_revisions r ON r.version=s.version
    WHERE s.singleton=true FOR SHARE OF s`);
  if (!active) throw new AppError(503, 'The exercise routing directory is being prepared. Please try again later.');
  return parsePilot(active.catalog);
}

export async function applyPilotCatalog(tx: Transaction, next: PilotCatalog = pilot, preservePublished = false) {
  if (next.mode !== 'exercise') throw new AppError(400, 'Only exercise catalogs can be activated here.');
  const serialized = JSON.stringify(next);
  const fingerprint = sha256(serialized);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(834215)`);
  const [active] = await tx.execute<{ pilot_id: string; version: string }>(
    sql`SELECT pilot_id, version FROM pilot_catalog_state WHERE singleton = true FOR UPDATE`,
  );
  if (active && active.pilot_id !== next.id) {
    throw new AppError(409, 'This database belongs to another pilot. Use a separate database for a different pilot ID.');
  }
  if (preservePublished && active && active.version !== next.version) return;
  const [revision] = await tx.execute<{ fingerprint: string }>(
    sql`SELECT fingerprint FROM pilot_catalog_revisions WHERE version = ${next.version}`,
  );
  if (revision && revision.fingerprint !== fingerprint) {
    throw new AppError(409, 'This revision already exists with different content. Assign a new catalog version.');
  }
  const knownAreas = sql.join(next.areas.map(({ id }) => sql`${id}`), sql`, `);
  const knownDesks = sql.join(next.desks.map(({ id }) => sql`${id}`), sql`, `);
  const [existing] = await tx.execute(sql`SELECT id::text FROM staff_accounts WHERE active AND desk NOT IN (${knownDesks})
    UNION ALL SELECT id FROM cases
    WHERE area NOT IN (${knownAreas}) OR desk NOT IN (${knownDesks}) LIMIT 1`);
  if (existing) throw new AppError(409, 'Retain areas and desks referenced by existing cases. Assign new IDs for new offices.');
  for (const area of next.areas) {
    const geometry = sql`ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(area.boundary)}::jsonb), 4326))`;
    const [shape] = await tx.execute<{ valid: boolean }>(sql`SELECT ST_IsValid(${geometry}) AND ST_Area(${geometry}) > 0 AS valid`);
    if (!shape.valid) throw new AppError(409, `Area "${area.id}" must have a valid, nonempty polygon. Check its boundaries in a GIS editor.`);
    await tx.execute(sql`INSERT INTO area_boundaries (id, boundary) VALUES (${area.id}, ${geometry})
      ON CONFLICT (id) DO UPDATE SET boundary = EXCLUDED.boundary`);
  }
  await tx.execute(sql`INSERT INTO pilot_catalog_revisions (version, fingerprint, catalog)
    VALUES (${next.version}, ${fingerprint}, ${serialized}::jsonb) ON CONFLICT (version) DO NOTHING`);
  await tx.execute(sql`INSERT INTO pilot_catalog_state (singleton, pilot_id, version, fingerprint)
    VALUES (true, ${next.id}, ${next.version}, ${fingerprint}) ON CONFLICT (singleton) DO UPDATE
    SET version = EXCLUDED.version, fingerprint = EXCLUDED.fingerprint, activated_at = now()
    WHERE pilot_catalog_state.fingerprint <> EXCLUDED.fingerprint`);
}

import { sql } from 'drizzle-orm';
import { pilot } from './directory';
import type { Transaction } from './db';
import { sha256 } from './security';
import { AppError } from './workflow';

const serialized = JSON.stringify(pilot);
const fingerprint = sha256(serialized);

export async function assertPilotReady(tx: Transaction) {
  const [applied] = await tx.execute<{ fingerprint: string }>(
    sql`SELECT fingerprint FROM pilot_catalog_state WHERE singleton = true FOR SHARE`,
  );
  if (applied?.fingerprint !== fingerprint) {
    throw new AppError(503, 'The exercise routing directory is being prepared. Please try again later.');
  }
}

export async function applyPilotCatalog(tx: Transaction) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(834215)`);
  const [active] = await tx.execute<{ pilot_id: string }>(
    sql`SELECT pilot_id FROM pilot_catalog_state WHERE singleton = true FOR UPDATE`,
  );
  if (active && active.pilot_id !== pilot.id) {
    throw new Error('This database belongs to another pilot. Use a separate database for a different pilot ID.');
  }
  const [revision] = await tx.execute<{ fingerprint: string }>(
    sql`SELECT fingerprint FROM pilot_catalog_revisions WHERE version = ${pilot.version}`,
  );
  if (revision && revision.fingerprint !== fingerprint) {
    throw new Error('This revision already exists with different content. Assign a new catalog version.');
  }
  const knownAreas = sql.join(pilot.areas.map(({ id }) => sql`${id}`), sql`, `);
  const knownDesks = sql.join(pilot.desks.map(({ id }) => sql`${id}`), sql`, `);
  const [existing] = await tx.execute(sql`SELECT id FROM cases
    WHERE area NOT IN (${knownAreas}) OR desk NOT IN (${knownDesks}) LIMIT 1`);
  if (existing) throw new Error('Retain areas and desks referenced by existing cases. Assign new IDs for new offices.');
  for (const area of pilot.areas) {
    const geometry = sql`ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(area.boundary)}::jsonb), 4326))`;
    const [shape] = await tx.execute<{ valid: boolean }>(sql`SELECT ST_IsValid(${geometry}) AND ST_Area(${geometry}) > 0 AS valid`);
    if (!shape.valid) throw new Error(`Area "${area.id}" must have a valid, nonempty polygon. Check its boundaries in a GIS editor.`);
    await tx.execute(sql`INSERT INTO area_boundaries (id, boundary) VALUES (${area.id}, ${geometry})
      ON CONFLICT (id) DO UPDATE SET boundary = EXCLUDED.boundary`);
  }
  await tx.execute(sql`INSERT INTO pilot_catalog_revisions (version, fingerprint, catalog)
    VALUES (${pilot.version}, ${fingerprint}, ${serialized}::jsonb) ON CONFLICT (version) DO NOTHING`);
  await tx.execute(sql`INSERT INTO pilot_catalog_state (singleton, pilot_id, version, fingerprint)
    VALUES (true, ${pilot.id}, ${pilot.version}, ${fingerprint}) ON CONFLICT (singleton) DO UPDATE
    SET version = EXCLUDED.version, fingerprint = EXCLUDED.fingerprint, activated_at = now()
    WHERE pilot_catalog_state.fingerprint <> EXCLUDED.fingerprint`);
}

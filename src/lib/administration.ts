import { sql } from 'drizzle-orm';
import { db, type Transaction } from './db';
import { applyPilotCatalog, getActivePilot } from './pilot-store';
import { parsePilot, type PilotCatalog } from './pilot-catalog';
import { decideRoute } from './routing';
import { refreshSummary } from './snapshots';
import { audit } from './staff';
import type { Staff, Target } from './staff-contracts';
import { categories } from './taxonomy';
import { AppError } from './workflow';
import type { Intake } from './contracts';

export async function getDraft(tx: Transaction | typeof db = db) {
  const [row] = await tx.execute<{ catalog: PilotCatalog; version: number }>(sql`SELECT catalog,version FROM pilot_draft WHERE singleton=true`);
  return row ?? { catalog: await getActivePilot(tx), version: 0 };
}

export async function saveDraft(actor: Staff, version: number, value: unknown) {
  const catalog = parsePilot(value);
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(834215)`);
    const active = await getActivePilot(tx);
    if (catalog.id !== active.id) throw new AppError(400, 'Use the active pilot ID.');
    const [saved] = await tx.execute<{ version: number }>(sql`INSERT INTO pilot_draft(singleton,catalog,version)
      SELECT true,${JSON.stringify(catalog)}::jsonb,1 WHERE ${version}=0 OR EXISTS(SELECT 1 FROM pilot_draft WHERE singleton)
      ON CONFLICT(singleton) DO UPDATE SET catalog=EXCLUDED.catalog,version=pilot_draft.version+1
      WHERE pilot_draft.version=${version} RETURNING version`);
    if (!saved) throw new AppError(409, 'The draft changed. Reload it before saving.');
    await audit(tx, actor, 'save_catalog_draft', catalog.version);
    return { catalog, version: saved.version };
  });
}

export async function publishDraft(actor: Staff, version: number) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(834215)`);
    const [draft] = await tx.execute<{ catalog: PilotCatalog; version: number }>(sql`SELECT catalog,version FROM pilot_draft WHERE singleton FOR UPDATE`);
    if (!draft || draft.version !== version) throw new AppError(409, 'Save and reload the current draft before publishing.');
    const catalog = parsePilot(draft.catalog);
    await applyPilotCatalog(tx, catalog);
    await refreshSummary(tx);
    await audit(tx, actor, 'publish_catalog', catalog.version);
    return { version: catalog.version };
  });
}

export async function previewDraft(input: Intake) {
  const { catalog } = await getDraft();
  if (input.area && !catalog.areas.some(({ id }) => id === input.area)) throw new AppError(400, 'Choose an area in the draft.');
  return decideRoute(input, [], catalog);
}

export function listTargets() {
  return db.execute<Target>(sql`SELECT desk,category,acknowledgment_hours AS "acknowledgmentHours",
    resolution_hours AS "resolutionHours" FROM service_targets ORDER BY desk,category`);
}

export async function saveTarget(actor: Staff, target: Target) {
  const { desks } = await getActivePilot();
  if (!desks.some(({ id }) => id === target.desk) || !categories.some(({ id }) => id === target.category)) {
    throw new AppError(400, 'Choose an active desk and category.');
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`INSERT INTO service_targets(desk,category,acknowledgment_hours,resolution_hours)
      VALUES (${target.desk},${target.category},${target.acknowledgmentHours},${target.resolutionHours})
      ON CONFLICT(desk,category) DO UPDATE SET acknowledgment_hours=EXCLUDED.acknowledgment_hours,
        resolution_hours=EXCLUDED.resolution_hours`);
    await audit(tx, actor, 'save_service_target', `${target.desk}/${target.category}`);
  });
}

export async function assignDeadlines(tx: Transaction, id: string) {
  await tx.execute(sql`UPDATE cases c SET acknowledged_at=NULL,
    acknowledgment_due=now()+(SELECT acknowledgment_hours FROM service_targets WHERE desk=c.desk AND category=c.category)*interval '1 hour',
    resolution_due=now()+(SELECT resolution_hours FROM service_targets WHERE desk=c.desk AND category=c.category)*interval '1 hour'
    WHERE c.id=${id}`);
}

export async function refreshAlerts(tx: Transaction) {
  await tx.execute(sql`INSERT INTO service_alerts(case_id,desk,kind,level,due_at)
    SELECT c.id,c.desk,d.kind,
      CASE WHEN now()>=d.deadline THEN 'escalation' ELSE 'reminder' END,d.deadline
    FROM cases c CROSS JOIN LATERAL (VALUES ('acknowledgment', CASE WHEN c.acknowledged_at IS NULL THEN c.acknowledgment_due END),
      ('resolution',c.resolution_due)) AS d(kind,deadline)
    WHERE c.desk IS NOT NULL AND c.status NOT IN ('resolved','confirmed','duplicate','referred')
      AND d.deadline<=now()+interval '1 hour'
    ON CONFLICT DO NOTHING`);
}

export function listAlerts(desk?: string) {
  return db.execute<{ id: string; desk: string; kind: string; level: string; dueAt: string }>(sql`
    SELECT DISTINCT ON (a.case_id,a.kind) a.case_id AS id,a.desk,a.kind,a.level,a.due_at AS "dueAt"
    FROM service_alerts a JOIN cases c ON c.id=a.case_id AND c.desk=a.desk
    WHERE (${desk ?? null}::text IS NULL OR a.desk=${desk ?? null})
      AND c.status NOT IN ('resolved','confirmed','duplicate','referred')
      AND (CASE a.kind WHEN 'acknowledgment' THEN CASE WHEN c.acknowledged_at IS NULL THEN c.acknowledgment_due END
        ELSE c.resolution_due END)=a.due_at
    ORDER BY a.case_id,a.kind,a.level ASC,a.created_at DESC LIMIT 100`);
}

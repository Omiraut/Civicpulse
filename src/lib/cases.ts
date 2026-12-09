import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db, type Transaction } from './db';
import { getActivePilot } from './pilot-store';
import { assignDeadlines } from './administration';
import { subscribeCase } from './notifications';
import { audit } from './staff';
import type { Staff } from './staff-contracts';
import type { CaseEvent, CaseView, CitizenUpdate, Intake, OfficerUpdate, Route, Status } from './contracts';
import { decideRoute } from './routing';
import { sha256, trackingCode, validateImage } from './security';
import { AppError, citizenTransition, officerTransition } from './workflow';

type CaseRow = {
  id: string; version: number; status: Status; description: string; category: string;
  area: string | null; desk: string | null; route: Route; location: string | null;
  image?: string | null; reported_at: Date | string; official_reference: string | null; incident_id: string; authority_receipt: string | null; acknowledgment_due: Date | null; resolution_due: Date | null; acknowledged_at: Date | null;
};

const baseColumns = sql`id, version, status, description, category, area, desk, route,
  location, created_at AS reported_at, official_reference, incident_id, authority_receipt, acknowledgment_due, resolution_due, acknowledged_at`;
const iso = (date: string | Date) => new Date(date).toISOString();
const point = (input: Intake) => input.coordinates
  ? sql`ST_SetSRID(ST_MakePoint(${input.coordinates.lng}, ${input.coordinates.lat}), 4326)`
  : sql`NULL`;

export async function previewRoute(input: Intake, executor?: Transaction): Promise<Route> {
  if (!executor) return db.transaction((tx) => previewRoute(input, tx));
  const pilot = await getActivePilot(executor);
  if (input.area && !pilot.areas.some((area) => area.id === input.area)) throw new AppError(400, 'Choose an active pilot area.');
  const matches = input.coordinates
    ? await executor.execute<{ id: string }>(sql`SELECT id FROM area_boundaries WHERE id IN (${sql.join(pilot.areas.map(({ id }) => sql`${id}`), sql`, `)})
        AND ST_Covers(boundary, ${point(input)})`)
    : [];
  return decideRoute(input, matches.map((match) => match.id), pilot);
}

async function toCase(row: CaseRow, executor: Transaction | typeof db, detail = true): Promise<CaseView> {
  const events = detail ? await executor.execute<CaseEvent>(
    sql`SELECT status, at, note, proof_reference AS "proofReference", proof_image AS "proofImage"
        FROM case_events WHERE case_id = ${row.id} ORDER BY id`,
  ) : [];
  return {
    id: row.id, version: row.version, status: row.status, description: row.description,
    category: row.category, area: row.area, desk: row.desk, route: row.route,
    location: row.location, image: row.image, reportedAt: iso(row.reported_at),
    officialReference: row.official_reference, authorityReceipt: row.authority_receipt,
    deadlines: { acknowledgment: row.acknowledgment_due ? iso(row.acknowledgment_due) : null,
      resolution: row.resolution_due ? iso(row.resolution_due) : null, acknowledged: Boolean(row.acknowledged_at) }, duplicateOf: row.id === row.incident_id ? null : row.incident_id,
    events: events.map((event) => ({ ...event, at: iso(event.at) })),
  };
}

async function addEvent(tx: Transaction, id: string, event: Omit<CaseEvent, 'at'>, notifications: boolean, notifyDesk: boolean) {
  await tx.execute(sql`INSERT INTO case_events (case_id, status, note, proof_reference, proof_image)
    VALUES (${id}, ${event.status}, ${event.note}, ${event.proofReference ?? null}, ${event.proofImage ?? null})`);
  if (notifications) await tx.execute(sql`INSERT INTO outbox (case_id, kind,status_snapshot) VALUES (${id}, 'citizen',${event.status})`);
  if (notifyDesk) await tx.execute(sql`INSERT INTO outbox (case_id, kind) VALUES (${id}, 'officer')`);
}

export async function createCase(input: Intake, key: string, staff?: Staff) {
  validateImage(input.image);
  if (!input.area && !input.coordinates && !input.location) {
    throw new AppError(400, 'Choose an area, add a pin, or describe where the incident happened.');
  }
  const code = trackingCode(key);
  const hash = sha256(JSON.stringify(staff ? { ...input, assistedBy: staff.id } : input));
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 1))`);
    const [previous] = await tx.execute<CaseRow & { request_hash: string }>(
      sql`SELECT ${baseColumns}, image, request_hash FROM cases WHERE request_key = ${key}::uuid`,
    );
    if (previous) {
      if (previous.request_hash !== hash) throw new AppError(409, 'This submission key already belongs to different report details.');
      return { case: await toCase(previous, tx), code, replay: true };
    }
    const route = await previewRoute(input, tx);
    const id = `CP-${randomBytes(6).toString('hex').toUpperCase()}`;
    const status = { assigned: 'submitted', review: 'review', referral: 'referred' }[route.kind] as Status;
    await tx.execute(sql`INSERT INTO cases
      (id, code_hash, request_key, request_hash, incident_id, status, description, category, area, desk,
       route, location, coordinates, image, notifications, assisted_by)
      VALUES (${id}, ${sha256(code)}, ${key}::uuid, ${hash}, ${id}, ${status}, ${input.description},
        ${route.category}, ${route.area}, ${route.desk}, ${JSON.stringify(route)}::jsonb,
        ${input.location ?? null}, ${point(input)}, ${input.image ?? null}, ${input.notifications}, ${staff?.id ?? null}::uuid)`);
    if (staff) await audit(tx, staff, 'assisted_intake', id);
    if (input.notificationToken) await subscribeCase(tx, id, input.notificationToken);
    if (route.desk) await assignDeadlines(tx, id);
    const [row] = await tx.execute<CaseRow>(sql`SELECT ${baseColumns},image FROM cases WHERE id=${id}`);
    await addEvent(tx, id, { status, note: route.reason }, input.notifications || Boolean(input.notificationToken), Boolean(route.desk));
    return { case: await toCase(row, tx), code, replay: false };
  });
}

export async function lookupCase(id: string, code: string) {
  const [row] = await db.execute<CaseRow>(sql`SELECT ${baseColumns}, image FROM cases WHERE id = ${id} AND code_hash = ${sha256(code)}`);
  if (!row) throw new AppError(404, 'We could not find a case with that ID and tracking code.');
  return toCase(row, db);
}

export async function deskCases(desk: string) {
  const rows = await db.execute<CaseRow>(sql`SELECT ${baseColumns} FROM cases WHERE desk = ${desk}
    ORDER BY (status IN ('confirmed','resolved','duplicate')),
      (COALESCE(CASE WHEN acknowledged_at IS NULL THEN acknowledgment_due END, resolution_due) <= now()) DESC NULLS LAST, created_at DESC LIMIT 100`);
  return Promise.all(rows.map((row) => toCase(row, db, false)));
}

export async function deskCase(id: string, desk: string) {
  const [row] = await db.execute<CaseRow>(sql`SELECT ${baseColumns}, image FROM cases WHERE id = ${id} AND desk = ${desk}`);
  if (!row) throw new AppError(404, 'This case is unavailable for the selected desk.');
  return toCase(row, db);
}

export async function updateByCitizen(input: CitizenUpdate) {
  return db.transaction(async (tx) => {
    const [row] = await tx.execute<CaseRow & { notifications: boolean }>(sql`SELECT ${baseColumns}, image, notifications
      FROM cases WHERE id = ${input.id} AND code_hash = ${sha256(input.code)} FOR UPDATE`);
    if (!row) throw new AppError(404, 'We could not find a case with that ID and tracking code.');
    checkVersion(row, input.version);
    const status = citizenTransition(row.status, input.action, row.desk, (await getActivePilot(tx)).reviewDesk);
    if (input.action !== 'confirm' && !input.note) throw new AppError(400, 'Add the information requested for this action.');
    if (input.action === 'record_reference' && input.note && input.note.length > 120) {
      throw new AppError(400, 'Use an official reference of up to 120 characters.');
    }
    const reference = input.action === 'record_reference' ? input.note! : row.official_reference;
    const [updated] = await tx.execute<CaseRow>(sql`UPDATE cases SET status = ${status},
      resolution_due = CASE WHEN ${status}='reopened' THEN now()+(SELECT resolution_hours FROM service_targets WHERE desk=cases.desk AND category=cases.category)*interval '1 hour' ELSE resolution_due END,
      official_reference = ${reference}, version = version + 1 WHERE id = ${row.id} RETURNING ${baseColumns}, image`);
    const note = input.action === 'record_reference' ? 'Citizen supplied a reference from an official channel.'
      : input.note || 'Citizen confirmed the resolution.';
    await addEvent(tx, row.id, { status, note }, false, Boolean(row.desk));
    return toCase(updated, tx);
  });
}

function checkVersion(row: CaseRow, version: number) {
  if (row.version !== version) throw new AppError(409, 'This case changed. Refresh the case before trying again.');
}

export async function updateByOfficer(id: string, desk: string, input: OfficerUpdate, staff?: Staff) {
  validateImage(input.proofImage);
  return db.transaction(async (tx) => {
    if (input.action === 'link_duplicate') await tx.execute(sql`SELECT pg_advisory_xact_lock(834206)`);
    const [row] = await tx.execute<CaseRow & { notifications: boolean }>(sql`SELECT ${baseColumns}, image, notifications
      FROM cases WHERE id = ${id} AND desk = ${desk} FOR UPDATE`);
    if (!row) throw new AppError(404, 'This case is unavailable for the selected desk.');
    checkVersion(row, input.version);
    const pilot = await getActivePilot(tx);
    const status = officerTransition(row.status, input.action, input.target, pilot.reviewDesk);
    const requiresNote = ['request_info', 'resolve', 'transfer', 'link_duplicate'].includes(input.action);
    if (requiresNote && !input.note) throw new AppError(400, 'Explain the action in the update note.');
    if (input.action === 'resolve' && !input.proofImage && !input.proofReference) {
      throw new AppError(400, 'Include a proof photo or an official action reference to resolve this case.');
    }
    let destination = desk;
    let route = row.route;
    let incident = row.incident_id;
    if (input.action === 'transfer') {
      const target = pilot.desks.find((item) => item.id === input.target);
      if (!target || target.id === desk || (target.area !== null && (
        ['police', 'revenue', 'government'].includes(row.category) || (desk !== pilot.reviewDesk && target.area !== row.area)
      ))) {
        throw new AppError(400, 'Select a different desk with jurisdiction over this case.');
      }
      destination = target.id;
      route = { ...route, area: target.area ?? route.area, kind: status === 'review' ? 'review' : 'assigned', desk: destination,
        reason: `Transferred to ${target.label}.`, version: pilot.version };
    }
    if (input.action === 'link_duplicate') {
      const [original] = await tx.execute<CaseRow>(sql`SELECT ${baseColumns} FROM cases
        WHERE id = ${input.target?.toUpperCase() ?? ''} AND desk = ${desk} AND incident_id = id FOR UPDATE`);
      const [child] = await tx.execute(sql`SELECT id FROM cases WHERE incident_id = ${id} AND id <> ${id} LIMIT 1`);
      if (!original || child || original.id === id || original.area !== row.area || original.category !== row.category) {
        throw new AppError(400, 'Choose an original case from this desk with the same area and category. A case with linked reports cannot become a duplicate.');
      }
      incident = original.id;
    }
    await tx.execute(sql`UPDATE cases SET status = ${status}, desk = ${destination},
      route = ${JSON.stringify(route)}::jsonb, area = ${route.area}, incident_id = ${incident}, version = version + 1,
      acknowledged_at=CASE WHEN ${input.action}='acknowledge' THEN now() ELSE acknowledged_at END,
      authority_receipt=CASE WHEN ${input.action}='acknowledge' THEN COALESCE(${input.authorityReceipt ?? null},authority_receipt)
        WHEN ${input.action}='transfer' THEN NULL ELSE authority_receipt END
      WHERE id = ${id}`);
    if (input.action === 'transfer') await assignDeadlines(tx,id);
    const [updated] = await tx.execute<CaseRow>(sql`SELECT ${baseColumns}, image FROM cases WHERE id=${id}`);
    if (staff) await audit(tx,staff,input.action,id);
    const note = input.note || (input.action === 'acknowledge' ? 'The receiving desk acknowledged the case.' : 'The desk started working on the case.');
    const recordedNote = input.action === 'acknowledge' && input.authorityReceipt ? `${note} Authority receipt: ${input.authorityReceipt}.` : note;
    await addEvent(tx, id, { status, note: recordedNote, proofReference: input.proofReference, proofImage: input.proofImage },
      row.notifications, input.action === 'transfer');
    return toCase(updated, tx);
  });
}

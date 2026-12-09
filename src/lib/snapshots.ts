import { sql } from 'drizzle-orm';
import { categories } from './directory';
import { getActivePilot } from './pilot-store';
import { db, type Transaction } from './db';
import { summarize, type DailyFact } from './reporting';
import type { Summary } from './contracts';

type Options = { days: string; area?: string; category?: string };
const snapshotKey = (options: Options) => [options.days, options.area ?? '', options.category ?? ''].join('/');

export async function refreshSummary(tx: Transaction) {
  const { areas } = await getActivePilot(tx);
  const facts = await tx.execute<DailyFact>(sql`
    WITH roots AS (
      SELECT c.id, c.area, c.category, c.status, c.created_at,
        MIN(e.at) FILTER (WHERE e.status = 'acknowledged') AS ack,
        MIN(e.at) FILTER (WHERE e.status = 'resolved') AS resolution
      FROM cases c LEFT JOIN case_events e ON e.case_id = c.id
      WHERE c.incident_id = c.id AND c.category <> 'police'
      GROUP BY c.id
    ), activity AS (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS date, area, category,
        'reported' AS kind, NULL::text AS status, NULL::float AS ack_hours, NULL::float AS res_hours
      FROM cases WHERE category <> 'police'
      UNION ALL
      SELECT (created_at AT TIME ZONE 'UTC')::date, area, category, 'incident', status,
        EXTRACT(epoch FROM (ack - created_at)) / 3600, EXTRACT(epoch FROM (resolution - created_at)) / 3600
      FROM roots
      UNION ALL
      SELECT (resolution AT TIME ZONE 'UTC')::date, area, category, 'resolved', NULL, NULL, NULL
      FROM roots WHERE resolution IS NOT NULL
    )
    SELECT date::text, area, category, kind, status, COUNT(*)::int AS count,
      ARRAY_AGG(ack_hours) FILTER (WHERE ack_hours >= 0) AS "acknowledgmentHours",
      ARRAY_AGG(res_hours) FILTER (WHERE res_hours >= 0) AS "resolutionHours"
    FROM activity WHERE date >= (now() AT TIME ZONE 'UTC')::date - 89
    GROUP BY date, area, category, kind, status
  `);
  const updatedAt = new Date().toISOString();
  const summaries: Record<string, Summary> = {};
  for (const days of ['7', '30', '90']) {
    for (const area of [undefined, ...areas.map(({ id }) => id)]) {
      for (const category of [undefined, ...categories.filter(({ id }) => id !== 'police').map(({ id }) => id)]) {
        const options = { days, area, category };
        summaries[snapshotKey(options)] = summarize(facts, updatedAt, options);
      }
    }
  }
  await tx.execute(sql`INSERT INTO public_snapshot (id, updated_at, facts)
    VALUES (1, ${updatedAt}::timestamptz, ${JSON.stringify(summaries)}::jsonb)
    ON CONFLICT (id) DO UPDATE SET updated_at = EXCLUDED.updated_at, facts = EXCLUDED.facts`);
}

export async function loadSummary(options: Options) {
  const [row] = await db.execute<{ summary: Summary | null }>(sql`
    SELECT facts -> ${snapshotKey(options)} AS summary FROM public_snapshot WHERE id = 1`);
  return row?.summary ?? summarize([], null, options);
}

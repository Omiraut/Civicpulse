import { sql } from 'drizzle-orm';
import { db } from './db';

export function similarCases(id: string, desk: string) {
  return db.execute<{ id: string; status: string; reportedAt: string; distance: number | null }>(sql`
    SELECT b.id,b.status,b.created_at AS "reportedAt",
      ROUND(ST_Distance(a.coordinates::geography,b.coordinates::geography))::int AS distance
    FROM cases a JOIN cases b ON b.desk=a.desk AND b.area=a.area AND b.category=a.category AND b.id<>a.id
    WHERE a.id=${id} AND a.desk=${desk} AND b.id=b.incident_id AND b.id<>a.incident_id
      AND a.category NOT IN ('police','revenue','government') AND b.created_at>=now()-interval '30 days'
      AND (ST_DWithin(a.coordinates::geography,b.coordinates::geography,150)
        OR (a.coordinates IS NULL AND a.location IS NOT NULL AND btrim(a.location)<>'' AND lower(btrim(a.location))=lower(btrim(b.location))))
    ORDER BY distance NULLS LAST,b.created_at DESC LIMIT 8`);
}

export function hotspots() {
  return db.execute<{ area: string; category: string; incidents: number }>(sql`
    SELECT area,category,COUNT(*)::int AS incidents FROM cases
    WHERE area IS NOT NULL AND id=incident_id AND category IN ('waste','roads','lights','drainage')
      AND created_at>=now()-interval '30 days'
    GROUP BY area,category HAVING COUNT(*)>=5 ORDER BY incidents DESC,area,category LIMIT 12`);
}

export async function districtCsv(month: string) {
  const rows = await db.execute(sql`
    WITH report_cases AS (
      SELECT c.*, e.first_ack, e.first_resolution, e.disputed FROM cases c
      LEFT JOIN LATERAL (SELECT min(at) FILTER (WHERE status='acknowledged') AS first_ack,
        min(at) FILTER (WHERE status='resolved') AS first_resolution,
        bool_or(status='reopened') AS disputed FROM case_events WHERE case_id=c.id) e ON true
      WHERE c.created_at>=${month+'-01'}::date AND c.created_at<${month+'-01'}::date+interval '1 month'
    )
    SELECT COALESCE(desk,'') AS desk,COALESCE(area,'') AS area,category,
      count(*) AS reports,count(*) FILTER (WHERE id=incident_id) AS incidents,
      count(*) FILTER (WHERE status IN ('resolved','confirmed')) AS resolved,
      count(*) FILTER (WHERE disputed) AS disputed,
      count(*) FILTER (WHERE status NOT IN ('resolved','confirmed','duplicate','referred')
        AND (resolution_due<now() OR (acknowledgment_due<now() AND acknowledged_at IS NULL))) AS overdue,
      round(percentile_cont(0.5) WITHIN GROUP(ORDER BY extract(epoch FROM first_ack-created_at)/3600)::numeric,1) AS median_ack_hours,
      round(percentile_cont(0.5) WITHIN GROUP(ORDER BY extract(epoch FROM first_resolution-created_at)/3600)::numeric,1) AS median_resolution_hours
    FROM report_cases GROUP BY desk,area,category ORDER BY desk,area,category`);
  const headings = ['desk','area','category','reports','incidents','resolved','disputed','overdue','median_ack_hours','median_resolution_hours'];
  const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"','""')}"`;
  return [headings.join(','), ...rows.map((row) => headings.map((heading) => cell(row[heading])).join(','))].join('\r\n');
}

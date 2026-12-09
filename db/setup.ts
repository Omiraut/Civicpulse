import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { randomBytes } from 'node:crypto';
import { pilot, sampleTracking } from '../src/lib/directory';
import { applyPilotCatalog } from '../src/lib/pilot-store';
import { sha256 } from '../src/lib/security';
import { demoEvents, makeDemoData } from './demo-data';

async function main() {
  try { loadEnvFile(); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const { db, client } = await import('../src/lib/db');
  const { sql } = await import('drizzle-orm');
  const { refreshSummary } = await import('../src/lib/snapshots');
  try {
    await client.unsafe(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
    await db.transaction(async (tx) => {
      await applyPilotCatalog(tx, pilot, true);
      const now = new Date();
      const demo = makeDemoData(now);
      for (const [index, item] of demo.entries()) {
        const original = item.status === 'duplicate'
          ? demo.slice(0, index).find((prior) => prior.area === item.area && prior.category === item.category
            && prior.desk === item.desk && prior.status !== 'duplicate') : undefined;
        const status = item.status === 'duplicate' && !original ? 'submitted' : item.status;
        const code = index === 0 && sampleTracking ? sampleTracking.code : randomBytes(20).toString('base64url');
        const [inserted] = await tx.execute(sql`INSERT INTO cases
          (id, code_hash, incident_id, status, description, category, area, desk, route, location, created_at)
          VALUES (${item.id}, ${sha256(code)}, ${original?.id ?? item.id}, ${status}, ${item.description},
            ${item.category}, ${item.area}, ${item.desk}, ${JSON.stringify(item.route)}::jsonb, ${item.location}, ${item.createdAt.toISOString()}::timestamptz)
          ON CONFLICT (id) DO NOTHING RETURNING id`);
        if (!inserted) continue;
        for (const event of demoEvents(status, item.createdAt, now)) {
          await tx.execute(sql`INSERT INTO case_events (case_id, status, at, note, proof_reference)
            VALUES (${item.id}, ${event.status}, ${event.at.toISOString()}::timestamptz, ${event.note}, ${event.proofReference})`);
        }
      }
      await refreshSummary(tx);
    });
    console.log(`Exercise catalog ${pilot.id} / ${pilot.version} is ready.`);
    if (sampleTracking) {
      console.log(`Sample tracking case: ${sampleTracking.id} / ${sampleTracking.code}.`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

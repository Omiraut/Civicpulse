import { loadEnvFile } from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

try { loadEnvFile(); } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

async function run() {
  const { sql } = await import('drizzle-orm');
  const { db, client } = await import('./lib/db');
  const { refreshSummary } = await import('./lib/snapshots');
  const { assertPilotReady } = await import('./lib/pilot-store');
  let running = true;
  process.on('SIGINT', () => { running = false; });
  process.on('SIGTERM', () => { running = false; });
  let refreshed = 0;
  while (running) {
    try {
      await db.transaction(async (tx) => {
        await assertPilotReady(tx);
        await tx.execute(sql`WITH batch AS (
          SELECT id, kind FROM outbox WHERE processed_at IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED
        ), logged AS (
          INSERT INTO demo_deliveries (outbox_id, audience) SELECT id, kind FROM batch
          ON CONFLICT (outbox_id) DO NOTHING
        )
        UPDATE outbox SET processed_at = now() WHERE id IN (SELECT id FROM batch)`);
        if (Date.now() - refreshed > 10_000) {
          const [lock] = await tx.execute<{ acquired: boolean }>(sql`SELECT pg_try_advisory_xact_lock(834207) AS acquired`);
          if (lock.acquired) await refreshSummary(tx);
        }
      });
      if (Date.now() - refreshed > 10_000) refreshed = Date.now();
    } catch (error) {
      console.error('Civic Pulse worker could not process its batch.', error);
    }
    await delay(3000);
  }
  await client.end();
}
void run();

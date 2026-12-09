import { loadEnvFile } from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

try { loadEnvFile(); } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

async function run() {
  const { sql } = await import('drizzle-orm');
  const { db, client } = await import('./lib/db');
  const { refreshSummary } = await import('./lib/snapshots');
  const { refreshAlerts } = await import('./lib/administration');
  const { dispatchNotification } = await import('./lib/notifications');
  let running = true;
  process.on('SIGINT', () => { running = false; });
  process.on('SIGTERM', () => { running = false; });
  let refreshed = 0;
  while (running) {
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`WITH batch AS (
          SELECT o.id, o.kind FROM outbox o JOIN cases c ON c.id=o.case_id
          WHERE o.processed_at IS NULL AND (o.kind='officer' OR c.notification_phone IS NULL)
          ORDER BY o.id LIMIT 100 FOR UPDATE OF o SKIP LOCKED
        ), logged AS (
          INSERT INTO demo_deliveries (outbox_id, audience) SELECT id, kind FROM batch
          ON CONFLICT (outbox_id) DO NOTHING
        )
        UPDATE outbox SET processed_at = now() WHERE id IN (SELECT id FROM batch)`);
        if (Date.now() - refreshed > 10_000) {
          const [lock] = await tx.execute<{ acquired: boolean }>(sql`SELECT pg_try_advisory_xact_lock(834207) AS acquired`);
          if (lock.acquired) {
            await refreshAlerts(tx);
            await refreshSummary(tx);
            await tx.execute(sql`UPDATE outbox SET delivery_state='unknown' WHERE delivery_state='sending' AND processed_at<now()-interval '5 minutes'`);
          }
        }
      });
      if (Date.now() - refreshed > 10_000) refreshed = Date.now();
      await dispatchNotification();
    } catch (error) {
      console.error('Civic Pulse worker could not process its batch.', error instanceof Error ? error.name : 'Unknown error');
    }
    await delay(3000);
  }
  await client.end();
}
void run();

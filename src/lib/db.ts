import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

const globals = globalThis as typeof globalThis & { civicClient?: ReturnType<typeof postgres> };
export const client = globals.civicClient ?? postgres(process.env.DATABASE_URL ?? 'postgres://civic:civic@127.0.0.1:5432/civic', { max: 8 });
globals.civicClient = client;
export const db = drizzle(client);
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

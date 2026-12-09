import { loadEnvFile } from 'node:process';
import { sql } from 'drizzle-orm';
import { emailSchema, passwordSchema } from '../src/lib/staff-contracts';

async function main() {
  try { loadEnvFile(); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const email = emailSchema.parse(process.argv[2]);
  const name = process.argv[3]?.trim();
  if (!name || name.length > 100) throw new Error('Provide the administrator’s display name.');
  let value = '';
  for await (const chunk of process.stdin) value += chunk.toString();
  const password = passwordSchema.parse(value.replace(/\r?\n$/, ''));
  const { db, client } = await import('../src/lib/db');
  const { hashPassword } = await import('../src/lib/staff');
  try {
    const hash = await hashPassword(password);
    const [admin] = await db.execute(sql`INSERT INTO staff_accounts(email,name,role,password_hash)
      VALUES (${email},${name},'admin',${hash}) ON CONFLICT(email) DO NOTHING RETURNING id`);
    if (!admin) throw new Error('An account already uses this email.');
    console.log('Administrator created.');
  } finally { await client.end(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });

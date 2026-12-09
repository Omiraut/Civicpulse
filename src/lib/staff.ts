import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { sql } from 'drizzle-orm';
import { db, type Transaction } from './db';
import { getActivePilot } from './pilot-store';
import { sha256, sessionSeconds } from './security';
import { type Staff, type StaffListItem, type inviteInput } from './staff-contracts';
import type { z } from 'zod';
import { AppError } from './workflow';

export const staffCookie = 'civic_staff';
const derive = promisify(scrypt);
const columns = sql`id, name, email, role, desk, duty`;

export async function hashPassword(password: string) {
  const salt = randomBytes(24).toString('hex');
  const derived = await derive(password, salt, 64) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function audit(tx: Transaction | typeof db, staff: Staff, action: string, subject: string | null = null) {
  await tx.execute(sql`INSERT INTO staff_audit (staff_id, action, subject) VALUES (${staff.id}::uuid,${action},${subject})`);
}

export async function limitAttempt(scope: string, maximum = 8) {
  const [row] = await db.execute<{ attempts: number }>(sql`INSERT INTO staff_auth_attempts (scope, window_start, attempts)
    VALUES (${sha256(scope)},now(),1) ON CONFLICT (scope) DO UPDATE SET
    attempts = CASE WHEN staff_auth_attempts.window_start < now()-interval '15 minutes' THEN 1 ELSE staff_auth_attempts.attempts+1 END,
    window_start = CASE WHEN staff_auth_attempts.window_start < now()-interval '15 minutes' THEN now() ELSE staff_auth_attempts.window_start END
    RETURNING attempts`);
  if (row.attempts > maximum) throw new AppError(429, 'Too many attempts. Try again in 15 minutes.');
}

async function createSession(staff: Staff, tx: Transaction) {
  const token = randomBytes(32).toString('base64url');
  await tx.execute(sql`INSERT INTO staff_sessions (token_hash,staff_id,expires_at)
    VALUES (${sha256(token)},${staff.id}::uuid,now()+${sessionSeconds}*interval '1 second')`);
  return { token, staff };
}

export async function login(email: string, password: string) {
  await limitAttempt(`login:${email}`);
  await limitAttempt('login:all', 300);
  const [row] = await db.execute<Staff & { password_hash: string | null }>(sql`SELECT ${columns}, password_hash
    FROM staff_accounts WHERE email=${email} AND active`);
  const [salt, hash] = (row?.password_hash ?? '').split(':');
  const derived = await derive(password, salt || 'civic-pulse-unused-account', 64) as Buffer;
  if (!row || !hash || !timingSafeEqual(derived, Buffer.from(hash, 'hex'))) throw new AppError(401, 'Email or password is incorrect.');
  const { password_hash: _password, ...staff } = row;
  return db.transaction(async (tx) => {
    await audit(tx, staff, 'sign_in');
    return createSession(staff, tx);
  });
}

export async function readStaff(token?: string) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [row] = await db.execute<Staff>(sql`SELECT a.id,a.name,a.email,a.role,a.desk,a.duty
    FROM staff_sessions s JOIN staff_accounts a ON a.id=s.staff_id
    WHERE s.token_hash=${sha256(token)} AND s.expires_at>now() AND a.active`);
  return row ?? null;
}

export async function signOut(token?: string) {
  if (token) await db.execute(sql`DELETE FROM staff_sessions WHERE token_hash=${sha256(token)}`);
}

export async function inviteStaff(actor: Staff, input: z.infer<typeof inviteInput>) {
  const desk = input.role === 'officer' ? input.desk : null;
  if (input.role === 'officer' && !(await getActivePilot()).desks.some((candidate) => candidate.id === desk)) throw new AppError(400, 'Choose the receiving desk.');
  const token = randomBytes(32).toString('base64url');
  return db.transaction(async (tx) => {
    const [created] = await tx.execute<{ id: string }>(sql`INSERT INTO staff_accounts
      (email,name,role,desk,duty,invite_hash,invite_expires)
      VALUES (${input.email},${input.name},${input.role},${desk ?? null},${input.duty},${sha256(token)},now()+interval '48 hours')
      ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name,role=EXCLUDED.role,desk=EXCLUDED.desk,duty=EXCLUDED.duty,
        invite_hash=EXCLUDED.invite_hash,invite_expires=EXCLUDED.invite_expires,active=true
      WHERE staff_accounts.password_hash IS NULL RETURNING id`);
    if (!created) throw new AppError(409, 'A staff account already uses this email.');
    await audit(tx, actor, 'invite', created.id);
    return { token };
  });
}

export async function acceptInvitation(token: string, password: string) {
  await limitAttempt('enroll:all', 100);
  const hash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const [staff] = await tx.execute<Staff>(sql`UPDATE staff_accounts SET password_hash=${hash}, invite_hash=NULL,invite_expires=NULL
      WHERE invite_hash=${sha256(token)} AND invite_expires>now() AND active RETURNING ${columns}`);
    if (!staff) throw new AppError(404, 'This invitation expired or was already used.');
    await audit(tx, staff, 'activate_account');
    return createSession(staff, tx);
  });
}

export function listStaff() {
  return db.execute<StaffListItem>(sql`SELECT ${columns},active,password_hash IS NOT NULL AS enrolled FROM staff_accounts ORDER BY name,email`);
}

export async function disableStaff(actor: Staff, id: string) {
  if (actor.id === id) throw new AppError(400, 'Use another administrator to deactivate your account.');
  await db.transaction(async (tx) => {
    await tx.execute(sql`UPDATE staff_accounts SET active=false WHERE id=${id}::uuid`);
    await tx.execute(sql`DELETE FROM staff_sessions WHERE staff_id=${id}::uuid`);
    await audit(tx, actor, 'deactivate', id);
  });
}

export function recentActivity() {
  return db.execute<{ id:string; name:string; action:string; subject:string|null; at:string }>(sql`
    SELECT e.id::text,a.name,e.action,e.subject,e.at FROM staff_audit e
    JOIN staff_accounts a ON a.id=e.staff_id ORDER BY e.id DESC LIMIT 50`);
}

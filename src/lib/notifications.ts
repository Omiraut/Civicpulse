import { randomBytes, timingSafeEqual } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Transaction } from './db';
import { sha256, sign } from './security';
import { AppError } from './workflow';

export const phoneSchema = z.string().trim().regex(/^\+[1-9][0-9]{7,14}$/, 'Use an international phone number such as +91 followed by the number.');
export const notifyChannel = z.enum(['sms','whatsapp']);
const pin = z.string().regex(/^\d{4,10}$/);
export const verifyStart = z.object({ phone: phoneSchema });
export const verifyFinish = verifyStart.extend({ code: pin, channel: notifyChannel, consent: z.literal(true) });

export function enabledChannels(): ('sms'|'whatsapp')[] {
  if (process.env.CIVIC_ENABLE_LIVE_NOTIFICATIONS !== 'true' || !process.env.TWILIO_ACCOUNT_SID ||
    !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_VERIFY_SERVICE_SID) return [];
  const channels: ('sms'|'whatsapp')[] = [];
  if (process.env.TWILIO_SMS_FROM) channels.push('sms');
  if (process.env.TWILIO_WHATSAPP_FROM && process.env.TWILIO_WHATSAPP_CONTENT_SID) channels.push('whatsapp');
  return channels;
}

async function twilio(url: string, fields: Record<string, string>) {
  const credentials = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
  return fetch(url, { method: 'POST', headers: { Authorization: `Basic ${credentials}` },
    body: new URLSearchParams(fields), redirect: 'error', signal: AbortSignal.timeout(10_000) });
}

export async function requestVerification(phone: string) {
  if (!enabledChannels().length) throw new AppError(503, 'Live notifications are unavailable.');
  const sid = encodeURIComponent(process.env.TWILIO_VERIFY_SERVICE_SID!);
  const response = await twilio(`https://verify.twilio.com/v2/Services/${sid}/Verifications`, { To: phone, Channel: 'sms' });
  if (!response.ok) throw new AppError(502, 'The verification provider could not send a code.');
}

export async function verifyPhone(phone: string, code: string, channel: 'sms'|'whatsapp') {
  if (!enabledChannels().includes(channel)) throw new AppError(503, 'This notification channel is unavailable.');
  const sid = encodeURIComponent(process.env.TWILIO_VERIFY_SERVICE_SID!);
  const response = await twilio(`https://verify.twilio.com/v2/Services/${sid}/VerificationCheck`, { To: phone, Code: code });
  if (!response.ok || (await response.json()).status !== 'approved') throw new AppError(400, 'The verification code is invalid or has expired.');
  const payload = Buffer.from(JSON.stringify({ phone, channel, expires: Date.now()+900_000, nonce: randomBytes(18).toString('hex') })).toString('base64url');
  return { token: `${payload}.${sign(`notification:${payload}`)}` };
}

const grantSchema = z.object({ phone: phoneSchema, channel: notifyChannel, expires: z.number(), nonce: z.string() });
export async function subscribeCase(tx: Transaction, id: string, token: string) {
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) throw new AppError(400, 'Verify the phone number again.');
  const expected = Buffer.from(sign(`notification:${payload}`));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual,expected)) throw new AppError(400, 'Verify the phone number again.');
  const grant = grantSchema.parse(JSON.parse(Buffer.from(payload,'base64url').toString('utf8')));
  if (grant.expires < Date.now() || !enabledChannels().includes(grant.channel)) throw new AppError(400, 'Verify the phone number again.');
  const [used] = await tx.execute(sql`INSERT INTO consumed_notification_grants(token_hash)
    VALUES (${sha256(token)}) ON CONFLICT DO NOTHING RETURNING token_hash`);
  if (!used) throw new AppError(409, 'Verify the phone number again before using it for a different case.');
  await tx.execute(sql`UPDATE cases SET notifications=true,notification_phone=${grant.phone},notification_channel=${grant.channel} WHERE id=${id}`);
}

export async function stopNotifications(id: string, code: string) {
  const [row] = await db.execute(sql`UPDATE cases SET notifications=false, notification_phone=NULL,notification_channel=NULL
    WHERE id=${id} AND code_hash=${sha256(code)} RETURNING id`);
  if (!row) throw new AppError(404, 'Case and code do not match.');
}

export async function dispatchNotification() {
  const channels = enabledChannels();
  if (!channels.length) return;
  const [job] = await db.execute<{ id: string; case_id: string; phone: string; channel: 'sms'|'whatsapp'; status: string }>(sql`
    WITH candidate AS (
      SELECT o.id,c.notification_phone AS phone,c.notification_channel AS channel,c.id AS case_id,
        COALESCE(o.status_snapshot,c.status) AS status
      FROM outbox o JOIN cases c ON c.id=o.case_id
      WHERE o.kind='citizen' AND o.processed_at IS NULL AND o.delivery_state IS NULL AND c.notifications AND c.notification_phone IS NOT NULL
        AND c.notification_channel IN (${sql.join(channels.map((value) => sql`${value}`),sql`, `)})
      ORDER BY o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
    )
    UPDATE outbox o SET delivery_state='sending',processed_at=now() FROM candidate
    WHERE o.id=candidate.id RETURNING candidate.*`);
  if (!job) return;
  let state = 'unknown';
  let reference: string | null = null;
  try {
    const [subscribed] = await db.execute(sql`SELECT id FROM cases WHERE id=${job.case_id} AND notifications
      AND notification_phone=${job.phone} AND notification_channel=${job.channel}`);
    if (!subscribed) state = 'cancelled';
    else {
      const fields: Record<string,string> = job.channel === 'sms'
        ? { From: process.env.TWILIO_SMS_FROM!, To: job.phone, Body: `Civic Pulse case ${job.case_id}: ${job.status.replaceAll('_',' ')}. Open Civic Pulse to see the case or stop updates.` }
        : { From: process.env.TWILIO_WHATSAPP_FROM!, To: `whatsapp:${job.phone}`, ContentSid: process.env.TWILIO_WHATSAPP_CONTENT_SID!,
          ContentVariables: JSON.stringify({ '1':job.case_id,'2':job.status.replaceAll('_',' ') }) };
      const account = encodeURIComponent(process.env.TWILIO_ACCOUNT_SID!);
      const response = await twilio(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`,fields);
      if (response.ok) {
        const value = await response.json();
        if (typeof value.sid === 'string') { state = 'accepted'; reference = value.sid; }
      } else if (response.status < 500) state = 'rejected';
    }
  } finally {
    await db.execute(sql`UPDATE outbox SET delivery_state=${state},delivery_reference=${reference} WHERE id=${job.id}::bigint`);
  }
}

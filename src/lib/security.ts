import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { desks } from './directory';
import { AppError } from './workflow';

export function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function sign(value: string) {
  const secret = process.env.CIVIC_DEMO_SECRET;
  if (!secret || secret.length < 32) throw new AppError(503, 'The demo session secret needs to be configured.');
  return createHmac('sha256', secret).update(value).digest('base64url');
}

export function trackingCode(key: string) {
  return sign(`tracking:${key}`).slice(0, 24);
}

export const deskCookie = 'civic_desk';
export const sessionSeconds = 8 * 60 * 60;

export function createDeskToken(desk: string) {
  if (!desks.some((item) => item.id === desk)) throw new AppError(400, 'Select a demo desk.');
  const payload = `${desk}.${Math.floor(Date.now() / 1000) + sessionSeconds}`;
  return `${payload}.${sign(`desk:${payload}`)}`;
}

export function readDeskToken(token?: string) {
  if (token) {
    const [desk, expires, signature, extra] = token.split('.');
    if (!extra && signature && Number(expires) > Date.now() / 1000 && desks.some((item) => item.id === desk)) {
      const expected = Buffer.from(sign(`desk:${desk}.${expires}`));
      const received = Buffer.from(signature);
      if (expected.length === received.length && timingSafeEqual(expected, received)) return desk;
    }
  }
  throw new AppError(401, 'Choose a demo desk to continue.');
}

export function validateImage(image?: string) {
  if (!image) return;
  const [mime, base64] = image.split(',');
  const data = Buffer.from(base64, 'base64');
  if (data.length > 1024 * 1024) throw new AppError(413, 'Choose a photo up to 1 MB.');
  const valid = data.toString('base64') === base64 && (
    (mime === 'data:image/jpeg;base64' && data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) ||
    (mime === 'data:image/png;base64' && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (mime === 'data:image/webp;base64' && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP')
  );
  if (!valid) throw new AppError(400, 'Upload a valid JPEG, PNG, or WebP photo.');
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { citizenUpdate, filters, intake, officerUpdate, tracking } from '@/lib/contracts';
import { createCase, deskCase, deskCases, lookupCase, previewRoute, updateByCitizen, updateByOfficer } from '@/lib/cases';
import { directory } from '@/lib/directory';
import { createDeskToken, deskCookie, readDeskToken, sessionSeconds } from '@/lib/security';
import { loadSummary } from '@/lib/snapshots';
import { AppError } from '@/lib/workflow';

const maxBody = 1_410_000;
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

async function parse<T>(request: NextRequest, schema: z.ZodType<T>): Promise<T> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new AppError(400, 'Use a JSON request body.');
  }
  const reader = request.body?.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let body = '';
  let value: unknown;
  try {
    if (reader) {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > maxBody) {
          void reader.cancel().catch(() => undefined);
          throw new AppError(413, 'The upload is too large.');
        }
        body += decoder.decode(chunk.value, { stream: true });
      }
    }
    value = JSON.parse(body + decoder.decode());
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, 'Enter a valid JSON request body.');
  }
  return schema.parse(value);
}

type Context = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, context: Context) {
  try {
    const [section, item, id, ...rest] = (await context.params).path;
    const method = request.method;
    if (method !== 'GET' && request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new AppError(403, 'Open Civic Pulse directly before submitting an update.');
    }
    if (rest.length) throw new AppError(404, 'This endpoint could not be found.');
    if (!item && section === 'directory' && method === 'GET') return json(directory);
    if (section === 'public' && item === 'summary' && !id && method === 'GET') {
      return json(await loadSummary(filters.parse(Object.fromEntries(request.nextUrl.searchParams))));
    }
    if (section === 'routing' && item === 'preview' && !id && method === 'POST') {
      return json(await previewRoute(await parse(request, intake)));
    }
    if (section === 'cases' && !item && method === 'POST') {
      const key = z.uuid().parse(request.headers.get('idempotency-key')).toLowerCase();
      const { replay, ...receipt } = await createCase(await parse(request, intake), key);
      return json(receipt, replay ? 200 : 201);
    }
    if (section === 'cases' && item === 'lookup' && !id && method === 'POST') {
      const { id: caseId, code } = await parse(request, tracking);
      return json(await lookupCase(caseId, code));
    }
    if (section === 'cases' && item === 'respond' && !id && method === 'POST') {
      return json(await updateByCitizen(await parse(request, citizenUpdate)));
    }
    if (section === 'demo' && item === 'session' && !id) {
      if (method === 'POST') {
        const { desk } = await parse(request, z.object({ desk: z.string() }));
        const result = json({ desk });
        result.cookies.set(deskCookie, createDeskToken(desk), { httpOnly: true, sameSite: 'strict', secure: usesHttps(request), maxAge: sessionSeconds, path: '/' });
        return result;
      }
      if (method === 'DELETE') {
        const result = new NextResponse(null, { status: 204 });
        result.cookies.set(deskCookie, '', { maxAge: 0, path: '/', sameSite: 'strict', secure: usesHttps(request) });
        return result;
      }
    }
    if (section === 'officer' && item === 'cases') {
      const desk = readDeskToken(request.cookies.get(deskCookie)?.value);
      if (method === 'GET') return json(id ? await deskCase(id, desk) : await deskCases(desk));
      if (method === 'PATCH' && id) return json(await updateByOfficer(id, desk, await parse(request, officerUpdate)));
    }
    throw new AppError(404, 'This endpoint could not be found.');
  } catch (error) {
    if (error instanceof AppError) return json({ error: { message: error.message } }, error.status);
    if (error instanceof z.ZodError) return json({ error: { message: error.issues[0]?.message ?? 'Check the request details.' } }, 400);
    console.error('Civic Pulse API request failed.', error instanceof Error ? error.message.split('\n')[0] : 'Unexpected error');
    return json({ error: { message: 'The service could not complete the request. Try again.' } }, 500);
  }
}

function usesHttps(request: NextRequest) {
  return request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;

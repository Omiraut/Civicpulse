import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { citizenUpdate, filters, intake, officerUpdate, tracking } from '@/lib/contracts';
import { createCase, deskCase, deskCases, lookupCase, previewRoute, updateByCitizen, updateByOfficer } from '@/lib/cases';
import { publicDirectory } from '@/lib/directory';
import { getActivePilot } from '@/lib/pilot-store';
import { acceptInvitation, audit, disableStaff, inviteStaff, limitAttempt, listStaff, login, readStaff, recentActivity, signOut, staffCookie } from '@/lib/staff';
import { acceptInput, credentials, inviteInput, targetInput } from '@/lib/staff-contracts';
import { getDraft, listAlerts, listTargets, previewDraft, publishDraft, saveDraft, saveTarget } from '@/lib/administration';
import { districtCsv, hotspots, similarCases } from '@/lib/insights';
import { enabledChannels, requestVerification, stopNotifications, verifyFinish, verifyPhone, verifyStart } from '@/lib/notifications';
import { db } from '@/lib/db';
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
    if (!item && section === 'directory' && method === 'GET') return json(publicDirectory(await getActivePilot()));
    if (section === 'public' && item === 'hotspots' && !id && method === 'GET') return json(await hotspots());
    if (section === 'notifications' && !id) {
      if (item==='channels' && method==='GET') return json(enabledChannels());
      if (item==='start' && method==='POST') {
        const {phone}=await parse(request,verifyStart);
        if (enabledChannels().length===0) throw new AppError(503,'Live notifications are unavailable.');
        await limitAttempt('verify:all',40);
        await limitAttempt(`verify:${phone}`,3);
        await requestVerification(phone);
        return json({ sent: true });
      }
      if (item==='verify' && method==='POST') {
        const {phone,code,channel}=await parse(request,verifyFinish);
        await limitAttempt(`pin:${phone}`,6);
        return json(await verifyPhone(phone,code,channel));
      }
      if (item==='stop' && method==='POST') {
        const {id:caseId,code}=await parse(request,tracking);
        await stopNotifications(caseId,code);
        return json({ stopped: true });
      }
    }
    if (section==='staff' && !id) {
      const token=request.cookies.get(staffCookie)?.value;
      if (item==='session' && method==='GET') return json(await readStaff(token));
      if (item==='session' && method==='DELETE') {
        await signOut(token);
        const result=new NextResponse(null,{status:204});
        result.cookies.delete(staffCookie);
        return result;
      }
      if (item==='session' && method==='POST') {
        const {email,password}=await parse(request,credentials);
        const session=await login(email,password);
        return staffSession(request,session);
      }
      if (item==='accept' && method==='POST') {
        const {token:invitation,password}=await parse(request,acceptInput);
        return staffSession(request,await acceptInvitation(invitation,password));
      }
    }
    if (section==='admin') {
      const staff=await readStaff(request.cookies.get(staffCookie)?.value);
      if (!staff || staff.role!=='admin') throw new AppError(403,'Sign in with a pilot administrator account.');
      if (item==='audit' && !id && method==='GET') return json(await recentActivity());
      if (item==='staff' && !id && method==='GET') return json(await listStaff());
      if (item==='staff' && !id && method==='POST') return json(await inviteStaff(staff,await parse(request,inviteInput)),201);
      if (item==='staff' && id && method==='DELETE') {
        await disableStaff(staff,z.uuid().parse(id));
        return new NextResponse(null,{status:204});
      }
      if (item==='catalog' && !id && method==='GET') return json(await getDraft());
      if (item==='catalog' && !id && method==='POST') {
        const { version,catalog }=await parse(request,z.object({version:z.number().int().min(0),catalog:z.unknown()}));
        return json(await saveDraft(staff,version,catalog));
      }
      if (item==='catalog' && id==='preview' && method==='POST') return json(await previewDraft(await parse(request,intake)));
      if (item==='catalog' && id==='publish' && method==='POST') {
        const {version}=await parse(request,z.object({version:z.number().int().positive()}));
        return json(await publishDraft(staff,version));
      }
      if (item==='targets' && !id && method==='GET') return json(await listTargets());
      if (item==='targets' && !id && method==='POST') { await saveTarget(staff,await parse(request,targetInput)); return json(await listTargets()); }
      if (item==='alerts' && !id && method==='GET') return json(await listAlerts());
      if (item==='reports' && !id && method==='GET') {
        const month=z.string().regex(/^20[0-9]{2}-(0[1-9]|1[0-2])$/).parse(request.nextUrl.searchParams.get('month'));
        const csv=await districtCsv(month);
        await audit(db,staff,'export_district_report',month);
        return new NextResponse(csv,{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':`attachment; filename="civic-pulse-${month}.csv"`,'cache-control':'no-store'}});
      }
    }
    if (section === 'public' && item === 'summary' && !id && method === 'GET') {
      return json(await loadSummary(filters.parse(Object.fromEntries(request.nextUrl.searchParams))));
    }
    if (section === 'routing' && item === 'preview' && !id && method === 'POST') {
      return json(await previewRoute(await parse(request, intake)));
    }
    if (section === 'cases' && (!item || item==='assisted') && !id && method === 'POST') {
      const staff = item==='assisted' ? await readStaff(request.cookies.get(staffCookie)?.value) : null;
      if (item==='assisted' && !staff) throw new AppError(401,'Staff sign-in is required for assisted intake.');
      const key = z.uuid().parse(request.headers.get('idempotency-key')).toLowerCase();
      const { replay, ...receipt } = await createCase(await parse(request, intake), key, staff ?? undefined);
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
      if (process.env.CIVIC_DISABLE_DEMO_DESKS === 'true') throw new AppError(403,'Sign in with a staff account.');
      if (method === 'POST') {
        const { desk } = await parse(request, z.object({ desk: z.string() }));
        if (!(await getActivePilot()).desks.some((item)=>item.id===desk)) throw new AppError(400,'Choose an active desk.');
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
    if (section === 'officer') {
      const staff = await readStaff(request.cookies.get(staffCookie)?.value);
      if (staff && (staff.role !== 'officer' || !staff.desk)) throw new AppError(403,'Sign in with an officer account assigned to a desk.');
      if (!staff && process.env.CIVIC_DISABLE_DEMO_DESKS==='true') throw new AppError(401,'Sign in with a staff account.');
      const desk = staff?.desk ?? readDeskToken(request.cookies.get(deskCookie)?.value);
      if (!(await getActivePilot()).desks.some((entry)=>entry.id===desk)) throw new AppError(403,'The desk is unavailable in this pilot.');
      if (item==='alerts' && !id && method==='GET') return json(await listAlerts(staff && desk===(await getActivePilot()).reviewDesk ? undefined : desk));
      if (item==='similar' && id && method==='GET') {
        const matches=await similarCases(id,desk);
        if (staff) await audit(db,staff,'view_similar_cases',id);
        return json(matches);
      }
      if (item==='cases') {
        if (method==='GET') {
          const payload=id ? await deskCase(id,desk) : await deskCases(desk);
          if (staff) await audit(db,staff,id ? 'view_case' : 'view_queue',id ?? desk);
          return json(payload);
        }
        if (method==='PATCH' && id) return json(await updateByOfficer(id,desk,await parse(request,officerUpdate),staff ?? undefined));
      }
    }
    throw new AppError(404, 'This endpoint could not be found.');
  } catch (error) {
    if (error instanceof AppError) return json({ error: { message: error.message } }, error.status);
    if (error instanceof z.ZodError) return json({ error: { message: error.issues[0]?.message ?? 'Check the request details.' } }, 400);
    console.error('Civic Pulse API request failed.', error instanceof Error ? error.message.split('\n')[0] : 'Unexpected error');
    return json({ error: { message: 'The service could not complete the request. Try again.' } }, 500);
  }
}

function staffSession(request: NextRequest, session: NonNullable<Awaited<ReturnType<typeof login>>>) {
  const result=json(session.staff);
  result.cookies.set(staffCookie,session.token,{httpOnly:true,sameSite:'strict',secure:usesHttps(request),maxAge:sessionSeconds,path:'/'});
  return result;
}

function usesHttps(request: NextRequest) {
  return request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;

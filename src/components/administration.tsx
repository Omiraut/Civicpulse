'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { categories } from '@/lib/taxonomy';
import type { Route } from '@/lib/contracts';
import { pilotSchema, type PilotCatalog } from '@/lib/pilot-catalog';
import type { Staff, StaffListItem, Target } from '@/lib/staff-contracts';
import { api, dateLabel, ErrorMessage, PageHeading, RoutingNotice } from './shared';
import { usePilot, usePilotLabels } from './pilot-context';

type Draft = { catalog: PilotCatalog; version: number };
type Alert = { id: string; desk: string; kind: string; level: string; dueAt: string };
const tabs = ['Staff', 'Routing catalog', 'Deadlines', 'District reports'] as const;
const post = (value: unknown): RequestInit => ({ method:'POST',body:JSON.stringify(value) });
const fields = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
};

function Field({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return <div className="field"><label htmlFor={name}>{label}</label>{children}</div>;
}

export function Administration({ staff }: { staff: Staff }) {
  const [tab,setTab]=useState<(typeof tabs)[number]>('Staff');
  return <>
    <PageHeading title="Pilot administration" description="Manage district offices, staff access, service deadlines, and reporting." />
    <nav className="inline-actions operations-header" aria-label="Administration sections">
      {tabs.map((name)=><button key={name} className={`button ${tab===name ? 'primary':'outline'}`} type="button" aria-pressed={tab===name} onClick={()=>setTab(name)}>{name}</button>)}
    </nav>
    {tab==='Staff' && <StaffPanel self={staff.id} />}
    {tab==='Routing catalog' && <CatalogPanel />}
    {tab==='Deadlines' && <DeadlinesPanel />}
    {tab==='District reports' && <ReportsPanel />}
  </>;
}

function StaffPanel({ self }: { self: string }) {
  const { desks }=usePilot();
  const { deskLabel }=usePilotLabels();
  const [staff,setStaff]=useState<StaffListItem[]>([]);
  const [auditLog,setAuditLog]=useState<{id:string;name:string;action:string;subject:string|null;at:string}[]>([]);
  const [invite,setInvite]=useState('');
  const [role,setRole]=useState('officer');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function load() {
    const [accounts,events]=await Promise.all([api<StaffListItem[]>('/admin/staff'),api<typeof auditLog>('/admin/audit')]);
    setStaff(accounts);setAuditLog(events);
  }
  useEffect(()=>{ void load().catch((failure)=>setError(failure.message)); },[]);
  async function execute(action:()=>Promise<void>) {
    setBusy(true);setError('');
    try { await action();await load(); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <>
    <ErrorMessage message={error} />
    <div className="operations-grid">
      <section className="panel form-panel">
        <h2 id="invite-title">Invite a staff member</h2>
        <form method="post" aria-labelledby="invite-title" onSubmit={(event)=>{
          const input=fields(event);
          void execute(async()=>{ setInvite('');const result=await api<{token:string}>('/admin/staff',post(input));setInvite(result.token); });
        }}>
          <Field name="staff-name" label="Full name"><input id="staff-name" name="name" maxLength={100} required /></Field>
          <Field name="invite-email" label="Work email"><input id="invite-email" name="email" type="email" required /></Field>
          <Field name="invite-role" label="Role"><select id="invite-role" name="role" value={role} onChange={(event)=>setRole(event.target.value)}><option value="officer">Desk officer</option><option value="admin">District administrator</option></select></Field>
          {role==='officer' && <>
            <Field name="invite-desk" label="Assigned desk"><select id="invite-desk" name="desk" required>{desks.map((desk)=><option key={desk.id} value={desk.id}>{desk.label}</option>)}</select></Field>
            <Field name="invite-duty" label="Desk duty"><select id="invite-duty" name="duty"><option value="primary">Primary</option><option value="backup">Backup</option></select></Field>
          </>}
          <button className="button primary" type="submit" disabled={busy}>Create invitation</button>
        </form>
        {invite && <div className="operation-block" role="status"><p>Share this one-time code privately. It expires after 48 hours.</p><code className="case-description">{invite}</code></div>}
      </section>
      <section className="panel form-panel"><h2>Staff accounts</h2>
        <ul className="operations-list">{staff.map((account)=><li key={account.id}>
          <div><strong>{account.name}</strong><small>{account.email} · {account.desk ? `${deskLabel(account.desk)} (${account.duty})` : 'Administrator'}</small>
            <small>{!account.active ? 'Inactive' : account.enrolled ? 'Active' : 'Invited'}</small></div>
          {account.active && account.id!==self && <button className="button outline button-small" type="button" disabled={busy} onClick={()=>{
            if (window.confirm(`Deactivate ${account.name} and revoke their sessions?`)) void execute(()=>api('/admin/staff/'+account.id,{method:'DELETE'}));
          }}>Deactivate</button>}
        </li>)}</ul>
      </section>
    </div>
    <section className="panel form-panel operation-block"><h2>Recent staff activity</h2>
      <ul className="operations-list">{auditLog.map((event)=><li key={event.id}><span>{event.name}<small>{event.subject}</small></span>
        <span>{event.action.replaceAll('_',' ')}<small>{dateLabel(event.at)}</small></span></li>)}</ul>
    </section>
  </>;
}

function CatalogPanel() {
  const router=useRouter();
  const { pilot }=usePilot();
  const [text,setText]=useState('');
  const [draft,setDraft]=useState<Draft>();
  const [dirty,setDirty]=useState(false);
  const [preview,setPreview]=useState<Route>();
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  function load(value: Draft) { setDraft(value);setText(JSON.stringify(value.catalog,null,2));setDirty(false); }
  useEffect(()=>{ void api<Draft>('/admin/catalog').then(load).catch((failure)=>setError(failure.message)); },[]);
  async function execute(action:()=>Promise<void>) {
    setBusy(true);setError('');setStatus('');
    try { await action(); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <>
    <ErrorMessage message={error} />{status && <p className="notice success" role="status">{status}</p>}
    <div className="operations-grid">
      <section className="panel form-panel"><h2 id="catalog-title">Catalog draft</h2>
        <p>Published revision {pilot.version}. Save a new version before publishing changes.</p>
        <form method="post" aria-labelledby="catalog-title" onSubmit={(event)=>{
          event.preventDefault();
          void execute(async()=>{load(await api<Draft>('/admin/catalog',post({version:draft?.version,catalog:JSON.parse(text)})));setStatus('Draft validated and saved.');});
        }}>
          <Field name="catalog-data" label="Catalog JSON"><textarea id="catalog-data" spellCheck={false} rows={19} value={text} onChange={(event)=>{setText(event.target.value);setDirty(true);setPreview(undefined);}} required /></Field>
          <div className="inline-actions">
            <button type="submit" className="button primary" disabled={busy || !draft}>Validate and save</button>
            <button type="button" className="button outline" disabled={busy || dirty || !draft?.version || draft.catalog.version===pilot.version} onClick={()=>{
              if (window.confirm('Publish the saved draft for all pilot users?')) void execute(async()=>{
                await api('/admin/catalog/publish',post({version:draft?.version}));setStatus('Pilot catalog published.');router.refresh();
              });
            }}>Publish saved draft</button>
          </div>
        </form>
      </section>
      <section className="panel form-panel"><h2 id="catalog-preview">Check routing</h2>
        <p>Try a sample report against the saved draft before publishing.</p>
        <form method="post" aria-labelledby="catalog-preview" onSubmit={(event)=>{
          const input=fields(event);
          void execute(async()=>{setPreview(await api('/admin/catalog/preview',post(input)));});
        }}>
          <Field name="test-area" label="Incident area"><select id="test-area" name="area" required>{draft?.catalog.areas.map(({id,label})=><option key={id} value={id}>{label}</option>)}</select></Field>
          <Field name="test-text" label="Sample report"><textarea required id="test-text" name="description" minLength={15} maxLength={2000} rows={3} /></Field>
          <button className="button primary" type="submit" disabled={busy || dirty || !draft}>Preview route</button>
        </form>
        {preview && <RoutingNotice route={preview} />}
        {draft && <div className="operation-block">
          <h3 id="catalog-tools">Add or replace catalog records</h3>
          <p className="field-help">Use the same ID to update an existing record. Changes appear in the JSON editor for review.</p>
          <form method="post" aria-label="Edit area" onSubmit={(event)=>{
            const input=fields(event);
            void execute(async()=>{
              const current=JSON.parse(text) as PilotCatalog;
              const entry=pilotSchema.shape.areas.element.parse({...current.areas.find(({id})=>id===input.areaId),id:input.areaId,label:input.areaName,mapLabel:input.mapLabel,
                kind:input.kind,boundary:JSON.parse(String(input.geometry))});
              setText(JSON.stringify({...current,areas:[...current.areas.filter(({id})=>id!==entry.id),entry]},null,2));setDirty(true);
            });
          }}>
            <Field name="new-area-id" label="Area ID"><input id="new-area-id" name="areaId" required pattern="[a-z0-9][a-z0-9-]{0,23}" /></Field>
            <Field name="new-area-name" label="Area name"><input id="new-area-name" name="areaName" required /></Field>
            <Field name="new-map-label" label="Map label"><input id="new-map-label" name="mapLabel" required /></Field>
            <Field name="new-area-kind" label="Area type"><select id="new-area-kind" name="kind">{['Municipality','Ward','Gram Panchayat','Village','Block','District'].map((kind)=><option key={kind}>{kind}</option>)}</select></Field>
            <Field name="new-geometry" label="GeoJSON boundary"><textarea id="new-geometry" name="geometry" rows={3} required /></Field>
            <button type="submit" className="button outline button-small">Update area in editor</button>
          </form>
          <form method="post" aria-label="Edit desk" onSubmit={(event)=>{
            const input=fields(event);
            void execute(async()=>{
              const current=JSON.parse(text) as PilotCatalog;
              const entry=pilotSchema.shape.desks.element.parse({...current.desks.find(({id})=>id===input.deskId),id:input.deskId,label:input.deskName,area:input.deskArea});
              setText(JSON.stringify({...current,desks:[...current.desks.filter(({id})=>id!==entry.id),entry]},null,2));setDirty(true);
            });
          }}>
            <Field name="new-desk-id" label="Desk ID"><input id="new-desk-id" name="deskId" required pattern="[a-z0-9][a-z0-9-]{0,23}" /></Field>
            <Field name="new-desk-name" label="Desk name"><input id="new-desk-name" name="deskName" required /></Field>
            <Field name="new-desk-area" label="Desk area ID"><input id="new-desk-area" name="deskArea" list="catalog-area-ids" required /></Field>
            <button type="submit" className="button outline button-small">Update desk in editor</button>
          </form>
          <form method="post" aria-label="Edit routing rule" onSubmit={(event)=>{
            const input=fields(event);
            void execute(async()=>{
              const current=JSON.parse(text) as PilotCatalog;
              const entry=pilotSchema.shape.rules.element.parse({...current.rules.find(({area,category})=>area===input.ruleArea && category===input.ruleCategory),area:input.ruleArea,category:input.ruleCategory,desk:input.ruleDesk});
              setText(JSON.stringify({...current,rules:[...current.rules.filter((known)=>known.area!==entry.area || known.category!==entry.category),entry]},null,2));setDirty(true);
            });
          }}>
            <Field name="new-rule-area" label="Rule area ID"><input id="new-rule-area" name="ruleArea" list="catalog-area-ids" required /></Field>
            <Field name="new-rule-category" label="Rule category"><select id="new-rule-category" name="ruleCategory">{categories.filter(({id})=>['waste','roads','lights','drainage'].includes(id)).map(({id,label})=><option key={id} value={id}>{label}</option>)}</select></Field>
            <Field name="new-rule-desk" label="Receiving desk ID"><input id="new-rule-desk" name="ruleDesk" list="catalog-desk-ids" required /></Field>
            <button type="submit" className="button outline button-small">Update rule in editor</button>
          </form>
          <datalist id="catalog-area-ids">{draft.catalog.areas.map(({id})=><option key={id} value={id} />)}</datalist>
          <datalist id="catalog-desk-ids">{draft.catalog.desks.map(({id})=><option key={id} value={id} />)}</datalist>
        </div>}
      </section>
    </div>
  </>;
}

function DeadlinesPanel() {
  const { desks }=usePilot();
  const { deskLabel }=usePilotLabels();
  const [targets,setTargets]=useState<Target[]>([]);
  const [alerts,setAlerts]=useState<Alert[]>([]);
  const [error,setError]=useState('');
  const [saved,setSaved]=useState(false);
  async function load() {
    const [rules, incidents]=await Promise.all([api<Target[]>('/admin/targets'),api<Alert[]>('/admin/alerts')]);
    setTargets(rules);setAlerts(incidents);
  }
  useEffect(()=>{void load().catch((failure)=>setError(failure.message));},[]);
  return <>
    <ErrorMessage message={error} />
    <div className="operations-grid">
      <section className="panel form-panel"><h2 id="targets-title">Service targets</h2>
        <p>Targets apply to new desk assignments. The review desk can monitor unacknowledged and overdue cases.</p>
        <form method="post" aria-labelledby="targets-title" onSubmit={async(event)=>{
          const input=fields(event);setError('');setSaved(false);
          try {setTargets(await api('/admin/targets',post({...input,acknowledgmentHours:Number(input.acknowledgmentHours),resolutionHours:Number(input.resolutionHours)})));setSaved(true);}
          catch (failure) {setError((failure as Error).message);}
        }}>
          <Field name="target-desk" label="Desk"><select id="target-desk" name="desk" required>{desks.map(({id,label})=><option key={id} value={id}>{label}</option>)}</select></Field>
          <Field name="target-category" label="Issue category"><select id="target-category" name="category" required>{categories.map(({id,label})=><option key={id} value={id}>{label}</option>)}</select></Field>
          <div className="fields-two">
            <Field name="ack-hours" label="Acknowledgment hours"><input id="ack-hours" name="acknowledgmentHours" type="number" min="1" max="720" defaultValue="24" required /></Field>
            <Field name="resolve-hours" label="Resolution hours"><input id="resolve-hours" name="resolutionHours" type="number" min="1" max="2160" defaultValue="72" required /></Field>
          </div>
          <button type="submit" className="button primary">Save target</button>
          {saved && <p className="notice success" role="status">Target saved.</p>}
        </form>
        <ul className="operations-list">{targets.map((target)=><li key={target.desk+'/'+target.category}>
          <span>{deskLabel(target.desk)}<small>{categories.find(({id})=>id===target.category)?.label}</small></span>
          <strong>{target.acknowledgmentHours}h / {target.resolutionHours}h</strong>
        </li>)}</ul>
      </section>
      <section className="panel form-panel"><h2>District reminders and escalations</h2>
        <button type="button" className="button outline button-small" onClick={()=>void load().catch((failure)=>setError(failure.message))}>Refresh alerts</button>
        {alerts.length===0 && <p className="field-help">No current alerts.</p>}
        <ul className="operations-list">{alerts.map((alert)=><li key={alert.id+'/'+alert.kind}>
          <span>{alert.id}<small>{deskLabel(alert.desk)} · {alert.kind} · {dateLabel(alert.dueAt)}</small></span>
          <strong>{alert.level==='escalation' ? 'Overdue' : 'Due soon'}</strong>
        </li>)}</ul>
      </section>
    </div>
  </>;
}

function ReportsPanel() {
  return <section className="panel form-panel operations-narrow"><h2 id="export-title">Monthly district report</h2>
    <p>Download counts and median response times grouped by desk, area and category.</p>
    <form action="/api/v1/admin/reports" method="get" aria-labelledby="export-title">
      <Field name="report-month" label="Reporting month"><input id="report-month" name="month" type="month" required /></Field>
      <button className="button primary" type="submit">Download CSV</button>
    </form>
  </section>;
}

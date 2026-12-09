'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Inbox, RefreshCw, ShieldCheck } from 'lucide-react';
import { usePilot,usePilotLabels } from './pilot-context';
import type { Staff } from '@/lib/staff-contracts';
import type { Status } from '@/lib/contracts';
import type { CaseView, OfficerUpdate } from '@/lib/contracts';
import { officerActions } from '@/lib/workflow';
import { api, CaseTimeline, categoryLabel, dateLabel, ErrorMessage, Notice, PageHeading, readPhoto, StatusBadge, useInteractive } from './shared';

const actionLabels: Record<OfficerUpdate['action'], string> = {
  acknowledge: 'Acknowledge receipt',
  start: 'Start work',
  request_info: 'Request information',
  resolve: 'Mark resolved',
  transfer: 'Transfer case',
  link_duplicate: 'Link duplicate report',
};

type Alert = { id: string; kind: string; level: string; dueAt: string };
type Similar = { id: string; status: Status; distance: number | null };
export function AuthorityDesk({ staff,demoEnabled }: { staff: Staff | null; demoEnabled: boolean }) {
  const router = useRouter();
  const { desks,reviewDesk }=usePilot();
  const { areaLabel,deskLabel }=usePilotLabels();
  const [alerts,setAlerts]=useState<Alert[]>([]);
  const [similar,setSimilar]=useState<Similar[]>([]);
  const [suggestedOriginal,setSuggestedOriginal]=useState('');
  const interactive = useInteractive();
  const [selectedDesk, setSelectedDesk] = useState(desks.find((desk) => desk.area !== null)?.id ?? reviewDesk);
  const [activeDesk,setActiveDesk]=useState(staff?.desk ?? '');
  const [cases, setCases] = useState<CaseView[]>([]);
  const [item, setItem] = useState<CaseView>();
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const [updateError, setUpdateError] = useState('');
  const [saved, setSaved] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');

  async function loadQueue() {
    const [queue, pending]=await Promise.all([api<CaseView[]>('/officer/cases'),api<Alert[]>('/officer/alerts')]);
    setCases(queue);setAlerts(pending);
  }
  useEffect(()=>{if (staff?.desk) void loadQueue().catch((failure)=>setError(failure.message));},[staff?.desk]);

  async function openDesk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setSaved('');
    try {
      await api('/demo/session', { method: 'POST', body: JSON.stringify({ desk: selectedDesk }) });
      await loadQueue();
      setActiveDesk(selectedDesk);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function refresh() {
    setBusy(true); setError('');
    try { await loadQueue(); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function selectCase(id: string) {
    setBusy(true); setError(''); setUpdateError(''); setSaved('');
    setSuggestedOriginal('');
    try {
      const [current,matches]=await Promise.all([api<CaseView>(`/officer/cases/${id}`),api<Similar[]>(`/officer/similar/${id}`)]);
      setItem(current);setSimilar(matches);
    }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function closeDesk() {
    setBusy(true); setError('');
    try {
      await api(staff ? '/staff/session' : '/demo/session', { method: 'DELETE' });
      if (staff) { router.push('/staff');router.refresh(); }
      setActiveDesk(''); setCases([]); setItem(undefined);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function update(payload: Omit<OfficerUpdate, 'version'>) {
    if (!item) return;
    setBusy(true); setUpdateError(''); setSaved('');
    try {
      const changed = await api<CaseView>(`/officer/cases/${item.id}`, {
        method: 'PATCH', body: JSON.stringify({ ...payload, version: item.version }),
      });
      if (changed.desk !== activeDesk) {
        setItem(undefined);
        setCases((previous) => previous.filter((row) => row.id !== changed.id));
        setSaved(`${changed.id} transferred to ${deskLabel(changed.desk)}.`);
      } else {
        setItem(changed);
        setCases((previous) => previous.map((row) => row.id === changed.id ? changed : row));
        setSaved('Case update saved.');
      }
    } catch (error) { setUpdateError((error as Error).message); }
    finally { setBusy(false); }
  }

  const visible = cases.filter((row) => statusFilter==='overdue' ? alerts.some((alert)=>alert.id===row.id && alert.level==='escalation') : statusFilter === 'all' || !['resolved', 'confirmed', 'duplicate'].includes(row.status));
  return <>
    <PageHeading eyebrow="DEPARTMENT WORKSPACE" title="Authority desk" description="Review jurisdiction, manage assigned cases, and document the action taken." />
    <noscript><p className="error">Enable JavaScript to open the demo authority desk.</p></noscript>
    {!activeDesk && (!demoEnabled || staff) ? <section className="panel form-panel operations-narrow">
      <h2>Officer sign-in required</h2><Link className="button primary" href="/staff">Staff access</Link>
    </section> : !activeDesk ? <div className="form-layout">
      <form inert={!interactive} className="panel form-panel" action="/api/v1/demo/session" method="post" aria-labelledby="desk-title" onSubmit={openDesk}>
        <h2 id="desk-title">Choose a demo desk</h2>
        <div className="field"><label htmlFor="desk">Authority</label><select id="desk" name="desk" value={selectedDesk} onChange={(event) => setSelectedDesk(event.target.value)}>
          {desks.map((desk) => <option key={desk.id} value={desk.id}>{desk.label}</option>)}</select></div>
        <ErrorMessage message={error} />
        <div className="form-actions"><button type="submit" className="button primary" disabled={busy}>{busy ? 'Opening…' : 'Open demo desk'} <ArrowRight size={17} /></button></div>
      </form>
      <aside className="form-aside"><section className="panel guidance"><ShieldCheck size={23} /><h3>Demo access</h3><p>Each fictional desk shows its own queue. Use sample reports and action references.</p><Link className="text-link" href="/staff">Staff sign-in</Link></section></aside>
    </div> : <>
      <div className="authority-header"><div><strong>{deskLabel(activeDesk)}</strong><span className="data-tag"><span /> {staff ? staff.duty+' officer' : 'Demo desk'}</span></div>
        <button className="button button-small outline" type="button" onClick={closeDesk} disabled={busy}>{staff ? 'Sign out' : 'Switch desk'}</button></div>
      <ErrorMessage message={error} />
      {staff && <div className="inline-actions operations-header"><Link href="/report?assisted=1" className="button outline button-small">Assisted intake</Link></div>}
      {!item && alerts.length>0 && <section className="panel form-panel operations-header">
        <h2>Service alerts</h2><ul className="operations-list">{alerts.map((alert)=><li key={alert.id+'/'+alert.kind}>
          <span>{alert.id} · {alert.kind}<small>{dateLabel(alert.dueAt)}</small></span>
          <strong>{alert.level==='escalation' ? 'Overdue' : 'Due soon'}</strong>
        </li>)}</ul>
      </section>}
      {saved && <div role="status"><Notice kind="success">{saved}</Notice></div>}
      {!item ? <section className="panel queue">
        <header className="case-header"><div><h2>Assigned cases</h2><p>{visible.length} in this view · latest 100 cases</p></div>
          <div className="inline-actions">
            <select name="queue-filter" aria-label="Queue filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="active">Open cases</option><option value="all">All cases</option><option value="overdue">Overdue</option></select>
            <button type="button" className="button outline button-small" onClick={refresh} disabled={busy}><RefreshCw size={15} /> Refresh</button>
          </div>
        </header>
        {!visible.length && <div className="queue-empty"><Inbox size={24} /><p>No cases in this view.</p></div>}
        <ul>{visible.map((row) => <li key={row.id}><button type="button" disabled={busy} onClick={() => selectCase(row.id)} className="queue-row">
          <span><strong>{row.id}</strong><small>{areaLabel(row.area)}</small></span>
          <span className="queue-category">{categoryLabel(row.category)}</span><StatusBadge status={row.status} /><ArrowRight size={17} />
        </button></li>)}</ul>
      </section> : <div className="stack">
        <div><button type="button" className="text-link" onClick={() => { setItem(undefined); setSaved(''); }}><ArrowLeft size={17} /> Back to queue</button></div>
        <CaseTimeline item={item} />
        {similar.length>0 && <section className="panel form-panel"><h2>Possible duplicate reports</h2><p>Check the report before linking it to an existing incident.</p>
          <ul className="operations-list">{similar.map((match)=><li key={match.id}><span>{match.id}<small>{match.distance===null ? 'Same landmark' : `About ${match.distance} m away`}</small></span>
            <button type="button" className="button outline button-small" onClick={()=>setSuggestedOriginal(match.id)}>Use as duplicate candidate</button></li>)}</ul>
        </section>}
        <OfficerForm candidate={suggestedOriginal} key={`${item.id}/${item.version}`} item={item} busy={busy} error={updateError}
          photoBusy={photoBusy} setPhotoBusy={setPhotoBusy} onError={setUpdateError} onUpdate={update} />
      </div>}
    </>}
  </>;
}

function OfficerForm({ item, busy, error, photoBusy, setPhotoBusy, onError, onUpdate,candidate }: {
  candidate: string;
  item: CaseView; busy: boolean; error: string; photoBusy: boolean;
  setPhotoBusy: (value: boolean) => void;
  onError: (value: string) => void;
  onUpdate: (payload: Omit<OfficerUpdate, 'version'>) => Promise<void>;
}) {
  const {desks,reviewDesk}=usePilot();
  const [action, setAction] = useState<OfficerUpdate['action']>();
  const [image, setImage] = useState<string>();
  const actions = officerActions(item.status);
  if (!actions.length) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    const form = new FormData(event.currentTarget);
    void onUpdate({
      action, note: String(form.get('note') ?? ''),
      target: String(form.get('target') ?? ''),
      authorityReceipt: String(form.get('authorityReceipt') ?? '') || undefined,
      proofReference: String(form.get('proofReference') ?? '') || undefined,
      proofImage: action === 'resolve' ? image : undefined,
    });
  }

  return <form className="panel form-panel" aria-labelledby="officer-update" onSubmit={submit} method="post">
    <h2 id="officer-update">Update case</h2>
    <div className="field"><label htmlFor="desk-action">Action</label><select id="desk-action" name="action" value={action ?? ''} required onChange={(event) => {
      setAction((event.target.value || undefined) as OfficerUpdate['action'] | undefined); setImage(undefined); onError('');
    }}><option value="">Choose an action</option>{actions.map((entry) => <option key={entry} value={entry}>{actionLabels[entry]}</option>)}</select></div>
    {action === 'transfer' && <div className="field"><label htmlFor="destination">Destination desk</label><select required name="target" id="destination">
      <option value="">Choose a desk</option>{desks.filter((desk) => desk.id !== item.desk && (desk.area === null || !['police', 'revenue', 'government'].includes(item.category) && (desk.area === item.area || item.desk === reviewDesk)))
        .map((desk) => <option key={desk.id} value={desk.id}>{desk.label}</option>)}</select></div>}
    {action === 'link_duplicate' && <div className="field"><label htmlFor="original">Original case ID</label><input name="target" id="original" key={candidate} defaultValue={candidate} required maxLength={24} /></div>}
    {!!action && <div className="field"><label htmlFor="action-note">Update note</label><textarea name="note" id="action-note" rows={3} maxLength={1000}
      required={['resolve', 'transfer', 'request_info', 'link_duplicate'].includes(action)} /></div>}
    {action==='acknowledge' && <div className="field"><label htmlFor="authority-receipt">Official authority receipt (optional)</label>
      <input name="authorityReceipt" id="authority-receipt" maxLength={120} /></div>}
    {action === 'resolve' && <>
      <p className="field-help">Provide at least one form of proof.</p>
      <div className="fields-two">
        <div className="field"><label htmlFor="proof-reference">Official action reference</label><input id="proof-reference" name="proofReference" maxLength={120} placeholder="e.g. DEMO-WORK-42" /></div>
        <div className="field"><label htmlFor="proof-photo">Proof photo</label><input id="proof-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp"
          onChange={async (event) => {
            onError(''); setPhotoBusy(true);
            try { setImage(await readPhoto(event)); } catch (error) { setImage(undefined); onError((error as Error).message); }
            finally { setPhotoBusy(false); }
          }} /></div>
      </div>
    </>}
    <ErrorMessage message={error} />
    <div className="form-actions"><button type="submit" className="button primary" disabled={busy || photoBusy}>{busy ? 'Saving…' : 'Save update'} <ArrowRight size={17} /></button></div>
  </form>;
}

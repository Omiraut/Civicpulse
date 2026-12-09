'use client';

import { ArrowRight, KeyRound, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { sampleTracking } from '@/lib/directory';
import type { CaseView, CitizenUpdate } from '@/lib/contracts';
import { citizenActions } from '@/lib/workflow';
import { api, CaseTimeline, ErrorMessage, Notice, PageHeading, useInteractive } from './shared';

const labels = { confirm: 'Confirm resolution', reopen: 'Dispute resolution', provide_info: 'Send requested information', record_reference: 'Save official reference' };

export function TrackForm({ initialId }: { initialId: string }) {
  const interactive = useInteractive();
  const sample = sampleTracking;
  const [id, setId] = useState(initialId);
  const [code, setCode] = useState('');
  const [credentials, setCredentials] = useState<{ id: string; code: string }>();
  const [item, setItem] = useState<CaseView>();
  const [error, setError] = useState('');
  const [updateError, setUpdateError] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<CitizenUpdate['action']>();
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState('');

  async function find(details: { id: string; code: string }) {
    setBusy(true); setError(''); setItem(undefined); setAction(undefined); setUpdateError(''); setFeedback('');
    try {
      setItem(await api<CaseView>('/cases/lookup', { method: 'POST', body: JSON.stringify(details) }));
      setCredentials(details);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function respond(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || !action || !credentials) return;
    setBusy(true); setUpdateError('');
    try {
      setItem(await api<CaseView>('/cases/respond', { method: 'POST',
        body: JSON.stringify({ ...credentials, action, version: item.version, note }) }));
      setFeedback('Your update was saved.');
      setAction(undefined);
      setNote('');
    } catch (error) { setUpdateError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeading eyebrow="CITIZEN SERVICES" title="Track a case" description="Open your private timeline using the Civic Pulse ID and tracking code from your receipt." />
    <noscript><p className="error">Enable JavaScript to use this demo form.</p></noscript>
    <div className="form-layout">
      <div className="stack">
        <form inert={!interactive} className="panel form-panel" action="/api/v1/cases/lookup" method="post" aria-labelledby="lookup-title" onSubmit={(event) => {
          event.preventDefault(); void find({ id, code });
        }}>
          <h2 id="lookup-title">Find your report</h2>
          <div className="fields-two">
            <div className="field"><label htmlFor="track-id">Civic Pulse ID</label><input id="track-id" name="id" required value={id}
              autoCapitalize="characters" spellCheck={false} maxLength={24} placeholder="CP-1042" onChange={(event) => setId(event.target.value)} /></div>
            <div className="field"><label htmlFor="track-code">Private tracking code</label><input id="track-code" name="code" required value={code}
              autoComplete="off" autoCapitalize="none" spellCheck={false} minLength={6} maxLength={64} type="password" onChange={(event) => setCode(event.target.value)} /></div>
          </div>
          <ErrorMessage message={error} />
          <div className="form-actions"><button className="button primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : 'Find case'} <Search size={17} /></button></div>
        </form>
        {item && <>
          <CaseTimeline item={item} />
          {feedback && <div role="status"><Notice kind="success">{feedback}</Notice></div>}
          {citizenActions(item.status).length > 0 && <section className="panel form-panel">
            <h2>Respond to this case</h2>
            <div className="inline-actions">
              {citizenActions(item.status).map((value) => <button className={`button ${value === action ? 'primary' : 'outline'}`} type="button" key={value}
                aria-pressed={value === action} onClick={() => { setAction(value); setNote(''); setUpdateError(''); }}>{labels[value]}</button>)}
            </div>
            {action && <form className="action-form" action="/api/v1/cases/respond" method="post" onSubmit={respond} aria-label={labels[action]}>
              {action === 'confirm' ? <p>Confirm that the reported issue has been resolved.</p>
                : <div className="field"><label htmlFor="citizen-note">{action === 'record_reference' ? 'Reference from the official portal' : 'Your response'}</label>
                  <textarea id="citizen-note" name="note" rows={3} required maxLength={action === 'record_reference' ? 120 : 1000} value={note}
                    onChange={(event) => setNote(event.target.value)} /></div>}
              <ErrorMessage message={updateError} />
              <button className="button primary" type="submit" disabled={busy}>Save response <ArrowRight size={17} /></button>
            </form>}
          </section>}
        </>}
      </div>
      {sample && <aside className="form-aside">
        <section className="panel guidance"><KeyRound size={23} /><h3>Try a sample case</h3><p>Explore the timeline for a street lighting report using fictional credentials.</p>
          <button className="text-link" type="button" disabled={busy || !interactive} onClick={() => {
            setId(sample.id); setCode(sample.code); void find(sample);
          }}>Load sample case <ArrowRight size={15} /></button>
        </section>
      </aside>}
    </div>
  </>;
}

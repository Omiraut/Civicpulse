'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { Staff } from '@/lib/staff-contracts';
import { api, ErrorMessage, PageHeading, useInteractive } from './shared';

export function StaffAccess({ staff }: { staff: Staff | null }) {
  const router = useRouter();
  const interactive = useInteractive();
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError('');
    try {
      const account = await api<Staff>(accept ? '/staff/accept' : '/staff/session', { method:'POST', body:JSON.stringify(fields) });
      router.push(account.role==='admin' ? '/admin' : '/authority');
      router.refresh();
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  return <>
    <PageHeading title="Staff access" description="Sign in to manage an authority queue or administer the district pilot." />
    <section className="panel form-panel operations-narrow">
      {staff ? <><h2>Signed in as {staff.name}</h2>
        <div className="inline-actions">
          <Link className="button primary" href={staff.role==='admin' ? '/admin' : '/authority'}>Open workspace</Link>
          <Link className="button outline" href="/report?assisted=1">Assisted intake</Link>
          <button type="button" className="button outline" onClick={async () => {
            try { await api('/staff/session',{method:'DELETE'}); router.refresh(); }
            catch (error) { setError((error as Error).message); }
          }}>Sign out</button>
        </div><ErrorMessage message={error} /></>
      : <><h2 id="staff-auth">{accept ? 'Accept an invitation' : 'Sign in'}</h2>
      <form inert={!interactive} onSubmit={submit} method="post" aria-labelledby="staff-auth">
        {accept
          ? <div className="field"><label htmlFor="staff-invite">Invitation code</label><input id="staff-invite" name="token" required autoComplete="off" spellCheck={false} /></div>
          : <div className="field"><label htmlFor="staff-email">Work email</label><input id="staff-email" name="email" type="email" autoComplete="username" required /></div>}
        <div className="field"><label htmlFor="staff-password">{accept ? 'New password' : 'Password'}</label><input id="staff-password" name="password" type="password"
          autoComplete={accept ? 'new-password' : 'current-password'} minLength={accept ? 12 : undefined} maxLength={128} required /></div>
        <ErrorMessage message={error} />
        <div className="form-actions split"><button type="button" className="button outline" onClick={() => { setAccept(!accept);setError(''); }}>{accept ? 'Back to sign-in' : 'I have an invitation'}</button>
          <button type="submit" className="button primary" disabled={busy}>{accept ? 'Activate account' : 'Sign in'}</button></div>
      </form></>}
    </section>
  </>;
}

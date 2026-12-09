'use client';

import { useEffect, useRef, useSyncExternalStore, type ChangeEvent, type ReactNode } from 'react';
import { ArrowUpRight, Check, Clock3, FileImage, Info, ShieldCheck } from 'lucide-react';
import { areas, categories, desks, statusLabels } from '@/lib/directory';
import type { CaseView, Route, Status } from '@/lib/contracts';

const subscribeToHydration = () => () => undefined;
const browserSnapshot = () => true;
const serverSnapshot = () => false;

export function useInteractive() {
  return useSyncExternalStore(subscribeToHydration, browserSnapshot, serverSnapshot);
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (options?.body) headers.set('content-type', 'application/json');
  const response = await fetch(`/api/v1${path}`, { ...options, headers, cache: 'no-store' });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? 'The service could not complete the request.');
  return data as T;
}

export function PageHeading({ eyebrow, title, description }: { eyebrow?: string; title: string; description: string }) {
  return <header className="page-heading">
    {eyebrow && <p className="eyebrow">{eyebrow}</p>}
    <h1>{title}</h1>
    <p>{description}</p>
  </header>;
}

export function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'success' | 'warning' }) {
  return <div className={`notice ${kind}`}>{kind === 'success' ? <Check size={19} /> : <Info size={19} />} <div>{children}</div></div>;
}

export function ErrorMessage({ message }: { message: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (message) ref.current?.focus(); }, [message]);
  return message ? <p ref={ref} className="error" role="alert" tabIndex={-1}>{message}</p> : null;
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`status-badge status-${status}`}><span />{statusLabels[status]}</span>;
}

export const areaLabel = (id: string | null) => areas.find((area) => area.id === id)?.label ?? 'Area pending review';
export const categoryLabel = (id: string) => categories.find((category) => category.id === id)?.label ?? 'Other';
export const deskLabel = (id: string | null) => desks.find((desk) => desk.id === id)?.label ?? 'Official filing channel';
export const dateLabel = (date: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(date));

export function RoutingNotice({ route }: { route: Route }) {
  return <Notice kind={route.kind === 'assigned' ? 'success' : 'info'}>
    <strong>{route.kind === 'assigned' ? deskLabel(route.desk) : route.kind === 'review' ? 'District review required' : 'File with the official authority'}</strong>
    <p>{route.reason}</p>
    {route.officialUrl && <a className="text-link" href={route.officialUrl} target="_blank" rel="noreferrer">Open official channel <ArrowUpRight size={15} /></a>}
  </Notice>;
}

export function CaseTimeline({ item }: { item: CaseView }) {
  return <section className="panel case-detail">
    <header className="case-header"><div><p className="eyebrow">CASE {item.id}</p><h2>{categoryLabel(item.category)}</h2></div><StatusBadge status={item.status} /></header>
    <p className="case-description">{item.description}</p>
    {item.image && <ProofImage source={item.image} label="Photo included with the report" />}
    <dl className="case-meta">
      <div><dt>Incident location</dt><dd>{areaLabel(item.area)}{item.location && <small>{item.location}</small>}</dd></div>
      <div><dt>Assigned authority</dt><dd>{deskLabel(item.desk)}</dd></div>
      {item.officialReference && <div><dt>Reference supplied by citizen</dt><dd>{item.officialReference}</dd></div>}
    </dl>
    {item.route.kind === 'referral' && <RoutingNotice route={item.route} />}
    {item.duplicateOf && <Notice>Linked to existing incident {item.duplicateOf}.</Notice>}
    <h3 className="timeline-title"><Clock3 size={18} /> Case timeline</h3>
    <ol className="timeline">
      {item.events.toReversed().map((event, index) => <li key={`${event.at}-${index}`}>
        <strong>{statusLabels[event.status]}</strong>
        <time dateTime={event.at}>{dateLabel(event.at)}</time>
        <p>{event.note}</p>
        {event.proofReference && <p className="proof-reference"><ShieldCheck size={15} /> Action reference: {event.proofReference}</p>}
        {event.proofImage && <ProofImage source={event.proofImage} label="Photo attached by the authority" />}
      </li>)}
    </ol>
  </section>;
}

function ProofImage({ source, label }: { source: string; label: string }) {
  return <details className="proof-image"><summary><FileImage size={16} /> {label}</summary><img src={source} alt={label} loading="lazy" /></details>;
}

export async function readPhoto(event: ChangeEvent<HTMLInputElement>) {
  const file = event.target.files?.[0];
  if (!file) return undefined;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
    event.target.value = '';
    throw new Error('Choose a JPEG, PNG, or WebP photo up to 1 MB.');
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The photo could not be read.'));
    reader.readAsDataURL(file);
  });
}

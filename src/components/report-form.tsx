'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, ClipboardList, LocateFixed, MapPin, PhoneCall, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { areas, categories, departments } from '@/lib/directory';
import { z } from 'zod';
import { intake, type CaseView, type Intake, type Route } from '@/lib/contracts';
import { suggestCategory } from '@/lib/routing';
import { api, areaLabel, categoryLabel, ErrorMessage, Notice, PageHeading, readPhoto, RoutingNotice, StatusBadge, useInteractive } from './shared';

const IncidentMap = dynamic(() => import('./incident-map'), { ssr: false, loading: () => <p className="field-help">Loading the pilot map…</p> });
type Receipt = { case: CaseView; code: string };

export function ReportForm() {
  const interactive = useInteractive();
  const [step, setStep] = useState(0);
  const [input, setInput] = useState<Intake>({ description: '', notifications: false });
  const [route, setRoute] = useState<Route>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [mapOpen, setMapOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const [locationNotice, setLocationNotice] = useState('');
  const [photoName, setPhotoName] = useState('');
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const idempotency = useRef<{ body: string; key: string } | null>(null);
  const setPointFromMap = useCallback((coordinates: NonNullable<Intake['coordinates']>) => {
    setInput((previous) => ({ ...previous, coordinates }));
    setLocationNotice('Incident pin added.');
  }, []);

  const suggested = suggestCategory(input.description);

  useEffect(() => { if (step > 0) stepHeading.current?.focus(); }, [step]);

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!input.area && !input.coordinates && !input.location?.trim()) {
      setError('Choose a pilot area, add a map pin, or enter the incident address.');
      return;
    }
    setBusy(true);
    try {
      const { image: _image, ...routingFields } = intake.parse(input);
      setRoute(await api<Route>('/routing/preview', { method: 'POST', body: JSON.stringify(routingFields) }));
      setStep(1);
    } catch (error) { setError(error instanceof z.ZodError ? error.issues[0].message : error instanceof Error ? error.message : 'Review your report details.'); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = JSON.stringify(intake.parse(input));
      if (idempotency.current?.body !== body) idempotency.current = { body, key: crypto.randomUUID() };
      setReceipt(await api<Receipt>('/cases', {
        method: 'POST', body, headers: { 'Idempotency-Key': idempotency.current.key },
      }));
      setStep(2);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  function useLocation() {
    if (!navigator.geolocation) { setLocationNotice('Location is unavailable. Choose the incident area manually.'); return; }
    setLocationNotice('Finding your location…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setInput((previous) => ({ ...previous, coordinates: { lat: coords.latitude, lng: coords.longitude } }));
      setLocationNotice('Location added. Keep it only if the incident happened here.');
    }, () => setLocationNotice('Location could not be obtained. Choose an area or place a pin.'), { timeout: 8000 });
  }

  return <>
    <PageHeading eyebrow="CITIZEN SERVICES" title="Report an issue" description="Tell us what happened and where. We’ll find the right pilot authority or official channel." />
    <div className="report-emergency"><PhoneCall size={16} /><span>Immediate danger?</span> <a className="text-link" href="tel:112">Call 112 <ArrowRight size={14} /></a></div>
    <noscript><p className="error">Enable JavaScript to use this demo form.</p></noscript>
    <div className="form-layout">
      <div>
        <ol className="steps" aria-label="Report progress">
          {['Issue details', 'Review', 'Receipt'].map((label, index) =>
            <li aria-current={index === step ? 'step' : undefined} className={index <= step ? 'current' : ''} key={label}>
              <span>{index < step ? <Check size={15} /> : index + 1}</span>{label}
            </li>)}
        </ol>

        {step === 0 && <form inert={!interactive} method="post" action="/api/v1/routing/preview" onSubmit={review} className="panel form-panel" aria-labelledby="report-details">
          <h2 id="report-details">What happened?</h2>
          <div className="field"><label htmlFor="description">Description <span aria-hidden="true">*</span></label>
            <textarea id="description" name="description" required minLength={15} maxLength={2000} rows={4} aria-describedby="description-help"
              value={input.description} onChange={(event) => setInput({ ...input, description: event.target.value })} placeholder="For example, two streetlights are out near the community library." />
            <p className="field-help" id="description-help">Use at least 15 characters. Leave out names, phone numbers, and other personal details.</p>
          </div>
          {suggested !== 'other' && !input.category && <div className="suggestion">
            <span>Suggested issue type: <strong>{categoryLabel(suggested)}</strong></span>
            <button type="button" className="button button-small outline" onClick={() => setInput({ ...input, category: suggested })}>Use suggestion</button>
          </div>}
          <div className="fields-two">
            <div className="field"><label htmlFor="report-category">Issue type</label>
              <select id="report-category" name="category" value={input.category ?? ''} onChange={(event) => setInput({ ...input, category: (event.target.value || undefined) as Intake['category'] })}>
                <option value="">Suggest from my description</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
              </select></div>
            <div className="field"><label htmlFor="department">Department</label>
              <select id="department" name="department" value={input.department ?? ''} onChange={(event) => setInput({ ...input, department: (event.target.value || undefined) as Intake['department'] })}>
                <option value="">I’m not sure</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.label}</option>)}
              </select></div>
          </div>
          <div className="form-divider" />
          <h2>Where did it happen?</h2>
          <div className="field"><label htmlFor="report-area">Incident area</label>
            <select id="report-area" name="area" value={input.area ?? ''} onChange={(event) => setInput({ ...input, area: (event.target.value || undefined) as Intake['area'] })}>
              <option value="">Choose an area or use the location options</option>
              {areas.map((area) => <option key={area.id} value={area.id}>{area.label}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="landmark">Address or landmark <small>Optional if an area or pin is provided</small></label>
            <input id="landmark" name="location" value={input.location ?? ''} maxLength={160}
              onChange={(event) => setInput({ ...input, location: event.target.value })} placeholder="Ward, street, village or nearby landmark" />
          </div>
          <div className="inline-actions">
            <button type="button" className="button outline button-small" onClick={() => setMapOpen(!mapOpen)} aria-expanded={mapOpen} aria-controls="map-options"><MapPin size={16} /> {mapOpen ? 'Hide map' : 'Pick on demo map'}</button>
            <button type="button" className="button outline button-small" onClick={useLocation}><LocateFixed size={16} /> Use my location</button>
          </div>
          <div id="map-options" hidden={!mapOpen}>
            {mapOpen && <><p className="field-help">Tap within a shaded pilot area to place the incident pin.</p>
              <IncidentMap point={input.coordinates} onSelect={setPointFromMap} /></>}
          </div>
          <p className="field-help" role="status">{locationNotice}</p>
          {input.coordinates && <p className="field-help">Pin: {input.coordinates.lat.toFixed(4)}, {input.coordinates.lng.toFixed(4)} <button className="text-link" type="button" onClick={() => { setInput({ ...input, coordinates: undefined }); setLocationNotice(''); }}>Remove pin</button></p>}
          <div className="form-divider" />
          <div className="field"><label htmlFor="report-photo">Evidence photo <small>Optional</small></label>
            <input id="report-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
              setError(''); setPhotoBusy(true); const name = event.target.files?.[0]?.name ?? '';
              try { const image = await readPhoto(event); setInput((old) => ({ ...old, image })); setPhotoName(name); }
              catch (error) { setInput((old) => ({ ...old, image: undefined })); setPhotoName(''); setError((error as Error).message); }
              finally { setPhotoBusy(false); }
            }} /><p className="field-help">JPEG, PNG, or WebP · up to 1 MB.{photoName && ` Attached: ${photoName}`}</p>
          </div>
          <label className="check-label"><input type="checkbox" name="notifications" checked={input.notifications}
            onChange={(event) => setInput({ ...input, notifications: event.target.checked })} /> Simulate WhatsApp updates for this case</label>
          <ErrorMessage message={error} />
          <div className="form-actions"><button type="submit" className="button primary" disabled={busy || photoBusy}>{busy ? 'Checking route…' : 'Review report'} <ArrowRight size={17} /></button></div>
        </form>}

        {step === 1 && route && <form method="post" action="/api/v1/cases" onSubmit={submit} className="panel form-panel" aria-labelledby="review-title">
          <h2 id="review-title" ref={stepHeading} tabIndex={-1}>Review your report</h2>
          <dl className="case-meta"><div><dt>Issue type</dt><dd>{categoryLabel(route.category)}</dd></div>
            <div><dt>Incident location</dt><dd>{areaLabel(route.area)}{input.location && <small>{input.location}</small>}</dd></div></dl>
          <p className="case-description">{input.description}</p>
          {photoName && <p className="field-help">Photo attached: {photoName}</p>}
          <RoutingNotice route={route} />
          <ErrorMessage message={error} />
          <div className="form-actions split"><button type="button" className="button outline" disabled={busy} onClick={() => { setError(''); setStep(0); }}><ArrowLeft size={17} /> Edit details</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit report'} <ArrowRight size={17} /></button></div>
        </form>}

        {step === 2 && receipt && <section className="panel form-panel" aria-labelledby="receipt-title">
          <div className="receipt-check"><Check size={24} /></div>
          <h2 id="receipt-title" ref={stepHeading} tabIndex={-1}>Report recorded</h2>
          <p role="status">Save both values below to open your private case timeline.</p>
          {input.notifications && <p className="field-help">WhatsApp updates for this report are simulated.</p>}
          <dl className="receipt-details"><div><dt>Civic Pulse ID</dt><dd>{receipt.case.id}</dd></div><div><dt>Private tracking code</dt><dd>{receipt.code}</dd></div></dl>
          <StatusBadge status={receipt.case.status} />
          <div className="receipt-route"><RoutingNotice route={receipt.case.route} /></div>
          <div className="form-actions"><Link className="button primary" href={`/track?id=${encodeURIComponent(receipt.case.id)}`}>Track a case <ArrowRight size={17} /></Link></div>
        </section>}
      </div>

      <aside className="form-aside" aria-label="Reporting guidance">
        <section className="panel guidance"><ClipboardList size={23} /><h3>What happens next</h3><p>Your Civic Pulse ID tracks the report from intake through authority updates and resolution.</p></section>
        <section className="panel guidance"><ShieldCheck size={23} /><h3>Demo reporting</h3><p>Use sample details. Pilot locations and authority desks are fictional, and notifications are simulated.</p></section>
      </aside>
    </div>
  </>;

}

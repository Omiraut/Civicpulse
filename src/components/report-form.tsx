'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, ClipboardList, LocateFixed, MapPin, PhoneCall, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { categories, departments } from '@/lib/directory';
import { issueMarathi,departmentMarathi } from '@/lib/citizen-language';
import { usePilot,usePilotLabels } from './pilot-context';
import { NotificationOptIn } from './notification-opt-in';
import { z } from 'zod';
import { intake, type CaseView, type Intake, type Route } from '@/lib/contracts';
import { suggestCategory } from '@/lib/routing';
import { api, categoryLabel, ErrorMessage, Notice, PageHeading, readPhoto, RoutingNotice, StatusBadge, useInteractive } from './shared';

const IncidentMap = dynamic(() => import('./incident-map'), { ssr: false, loading: () => <p className="field-help">Loading the pilot map…</p> });
type Receipt = { case: CaseView; code: string };

export function ReportForm({ assisted,marathi,channels }: { assisted: boolean; marathi: boolean; channels: ('sms'|'whatsapp')[] }) {
  const { areas }=usePilot();
  const { areaLabel }=usePilotLabels();
  const copy=(english:string,local:string)=>marathi ? local : english;
  const categoryName=(category:string)=>marathi ? issueMarathi[category] ?? categoryLabel(category) : categoryLabel(category);
  const [draftNotice,setDraftNotice]=useState('');
  const draftKey=assisted ? 'civic-assisted-draft' : 'civic-citizen-draft';

  function storeDraft(action:'save'|'restore'|'clear') {
    try {
      if (action==='clear') {localStorage.removeItem(draftKey);setDraftNotice(copy('Draft cleared.','मसुदा हटवला.'));return;}
      if (action==='save') {
        const { description,category,department,area,location }=input;
        localStorage.setItem(draftKey,JSON.stringify({description,category,department,area,location}));
        setDraftNotice(copy('Draft saved on this device.','या उपकरणावर मसुदा जतन केला.'));
        return;
      }
      const value=localStorage.getItem(draftKey);
      if (!value) {setDraftNotice(copy('No draft on this device.','या उपकरणावर मसुदा नाही.'));return;}
      const stored=intake.partial().parse(JSON.parse(value));
      setInput({description:stored.description ?? '',category:stored.category,department:stored.department,area:stored.area,location:stored.location,notifications:false});
      setPhotoName('');
      setDraftNotice(copy('Draft restored.','मसुदा पुन्हा उघडला.'));
    } catch {
      setDraftNotice(copy('Could not access the local draft.','या उपकरणावरील मसुदा उघडता आला नाही.'));
    }
  }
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
      delete routingFields.notificationToken;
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
      setReceipt(await api<Receipt>(assisted ? '/cases/assisted' : '/cases', {
        method: 'POST', body, headers: { 'Idempotency-Key': idempotency.current.key },
      }));
      try { localStorage.removeItem(draftKey); } catch { /* storage is optional */ }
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

  return <div lang={marathi ? 'mr' : 'en'}>
    <PageHeading eyebrow={copy('CITIZEN SERVICES','नागरिक सेवा')} title={assisted ? copy('Assisted intake','सहाय्यित तक्रार नोंदणी') : copy('Report an issue','तक्रार नोंदवा')}
      description={copy('Tell us what happened and where. We’ll find the right pilot authority or official channel.','काय आणि कुठे घडले ते सांगा. आम्ही योग्य विभाग किंवा अधिकृत मार्ग शोधू.')} />
    <Link className="text-link" href={`/report?${assisted ? 'assisted=1&' : ''}lang=${marathi ? 'en' : 'mr'}`} lang={marathi ? 'en' : 'mr'}>{marathi ? 'English' : 'मराठी'}</Link>
    <div className="report-emergency"><PhoneCall size={16} /><span>{copy('Immediate danger?','तातडीचा धोका आहे का?')}</span> <a className="text-link" href="tel:112">Call 112 <ArrowRight size={14} /></a></div>
    <noscript><p className="error">Enable JavaScript to use this demo form.</p></noscript>
    <div className="form-layout">
      <div>
        <ol className="steps" aria-label="Report progress">
          {[copy('Issue details','तक्रारीचा तपशील'),copy('Review','तपासा'),copy('Receipt','पावती')].map((label, index) =>
            <li aria-current={index === step ? 'step' : undefined} className={index <= step ? 'current' : ''} key={label}>
              <span>{index < step ? <Check size={15} /> : index + 1}</span>{label}
            </li>)}
        </ol>

        {step === 0 && <form inert={!interactive} method="post" action="/api/v1/routing/preview" onSubmit={review} className="panel form-panel" aria-labelledby="report-details">
          <h2 id="report-details">{copy('What happened?','काय घडले?')}</h2>
          <div className="field"><label htmlFor="description">{copy('Description ','वर्णन ')}<span aria-hidden="true">*</span></label>
            <textarea id="description" name="description" required minLength={15} maxLength={2000} rows={4} aria-describedby="description-help"
              value={input.description} onChange={(event) => setInput({ ...input, description: event.target.value })} placeholder={copy('For example, two streetlights are out near the community library.','उदा. सार्वजनिक वाचनालयाजवळ दोन पथदिवे बंद आहेत.')} />
            <p className="field-help" id="description-help">{copy('Use at least 15 characters. Leave out names, phone numbers, and other personal details.','किमान १५ अक्षरे वापरा. नावे, फोन नंबर किंवा इतर वैयक्तिक माहिती लिहू नका.')}</p>
          </div>
          {suggested !== 'other' && !input.category && <div className="suggestion">
            <span>Suggested issue type: <strong>{categoryName(suggested)}</strong></span>
            <button type="button" className="button button-small outline" onClick={() => setInput({ ...input, category: suggested })}>Use suggestion</button>
          </div>}
          <div className="fields-two">
            <div className="field"><label htmlFor="report-category">{copy('Issue type','तक्रारीचा प्रकार')}</label>
              <select id="report-category" name="category" value={input.category ?? ''} onChange={(event) => setInput({ ...input, category: (event.target.value || undefined) as Intake['category'] })}>
                <option value="">{copy('Suggest from my description','माझ्या वर्णनावरून प्रकार सुचवा')}</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{categoryName(category.id)}</option>)}
              </select></div>
            <div className="field"><label htmlFor="department">{copy('Department','विभाग')}</label>
              <select id="department" name="department" value={input.department ?? ''} onChange={(event) => setInput({ ...input, department: (event.target.value || undefined) as Intake['department'] })}>
                <option value="">{copy('I’m not sure','मला माहीत नाही')}</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{marathi ? departmentMarathi[department.id] : department.label}</option>)}
              </select></div>
          </div>
          <div className="form-divider" />
          <h2>{copy('Where did it happen?','घटना कुठे घडली?')}</h2>
          <div className="field"><label htmlFor="report-area">{copy('Incident area','घटनेचे क्षेत्र')}</label>
            <select id="report-area" name="area" value={input.area ?? ''} onChange={(event) => setInput({ ...input, area: (event.target.value || undefined) as Intake['area'] })}>
              <option value="">{copy('Choose an area or use the location options','क्षेत्र निवडा किंवा स्थान पर्याय वापरा')}</option>
              {areas.map((area) => <option key={area.id} value={area.id}>{area.label}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="landmark">{copy('Address or landmark ','पत्ता किंवा जवळची खूण ')}<small>{copy('Optional if an area or pin is provided','क्षेत्र किंवा पिन असल्यास ऐच्छिक')}</small></label>
            <input id="landmark" name="location" value={input.location ?? ''} maxLength={160}
              onChange={(event) => setInput({ ...input, location: event.target.value })} placeholder={copy('Ward, street, village or nearby landmark','वॉर्ड, रस्ता, गाव किंवा जवळची खूण')} />
          </div>
          <div className="inline-actions">
            <button type="button" className="button outline button-small" onClick={() => setMapOpen(!mapOpen)} aria-expanded={mapOpen} aria-controls="map-options"><MapPin size={16} /> {mapOpen ? copy('Hide map','नकाशा लपवा') : copy('Pick on demo map','नकाशावर स्थान निवडा')}</button>
            <button type="button" className="button outline button-small" onClick={useLocation}><LocateFixed size={16} /> {copy('Use my location','माझे स्थान वापरा')}</button>
          </div>
          <div id="map-options" hidden={!mapOpen}>
            {mapOpen && <><p className="field-help">Tap within a shaded pilot area to place the incident pin.</p>
              <IncidentMap point={input.coordinates} onSelect={setPointFromMap} /></>}
          </div>
          <p className="field-help" role="status">{locationNotice}</p>
          {input.coordinates && <p className="field-help">Pin: {input.coordinates.lat.toFixed(4)}, {input.coordinates.lng.toFixed(4)} <button className="text-link" type="button" onClick={() => { setInput({ ...input, coordinates: undefined }); setLocationNotice(''); }}>Remove pin</button></p>}
          <div className="form-divider" />
          <div className="field"><label htmlFor="report-photo">{copy('Evidence photo ','पुराव्याचा फोटो ')}<small>{copy('Optional','ऐच्छिक')}</small></label>
            <input id="report-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
              setError(''); setPhotoBusy(true); const name = event.target.files?.[0]?.name ?? '';
              try { const image = await readPhoto(event); setInput((old) => ({ ...old, image })); setPhotoName(name); }
              catch (error) { setInput((old) => ({ ...old, image: undefined })); setPhotoName(''); setError((error as Error).message); }
              finally { setPhotoBusy(false); }
            }} /><p className="field-help">JPEG, PNG, or WebP · up to 1 MB.{photoName && ` Attached: ${photoName}`}</p>
          </div>
          {channels.length ? <NotificationOptIn channels={channels} marathi={marathi} onToken={(notificationToken)=>setInput((old)=>({...old,notificationToken}))} /> : <label className="check-label"><input type="checkbox" name="notifications" checked={input.notifications}
            onChange={(event) => setInput({ ...input, notifications: event.target.checked })} /> {copy('Simulate WhatsApp updates for this case','या तक्रारीच्या WhatsApp सूचनांची चाचणी')}</label>}
          {assisted && <label className="check-label"><input type="checkbox" required name="assistedConsent" /> {copy('The resident asked me to submit this report.','नागरिकाने मला ही तक्रार नोंदवण्यास सांगितले आहे.')}</label>}
          <div className="inline-actions">
            <button type="button" className="button outline button-small" onClick={()=>storeDraft('save')}>{copy('Save draft on this device','या उपकरणावर मसुदा जतन करा')}</button>
            <button type="button" className="button outline button-small" onClick={()=>storeDraft('restore')}>{copy('Restore draft','मसुदा उघडा')}</button>
            <button type="button" className="text-link" onClick={()=>storeDraft('clear')}>{copy('Clear saved draft','मसुदा हटवा')}</button>
          </div>
          <p className="field-help" role="status">{draftNotice}</p>
          <ErrorMessage message={error} />
          <div className="form-actions"><button type="submit" className="button primary" disabled={busy || photoBusy}>{busy ? copy('Checking route…','विभाग शोधत आहे…') : copy('Review report','तक्रार तपासा')} <ArrowRight size={17} /></button></div>
        </form>}

        {step === 1 && route && <form method="post" action="/api/v1/cases" onSubmit={submit} className="panel form-panel" aria-labelledby="review-title">
          <h2 id="review-title" ref={stepHeading} tabIndex={-1}>{copy('Review your report','तक्रार तपासा')}</h2>
          <dl className="case-meta"><div><dt>{copy('Issue type','तक्रारीचा प्रकार')}</dt><dd>{categoryName(route.category)}</dd></div>
            <div><dt>{copy('Incident location','घटनेचे स्थान')}</dt><dd>{areaLabel(route.area)}{input.location && <small>{input.location}</small>}</dd></div></dl>
          <p className="case-description">{input.description}</p>
          {photoName && <p className="field-help">Photo attached: {photoName}</p>}
          <RoutingNotice route={route} />
          <ErrorMessage message={error} />
          <div className="form-actions split"><button type="button" className="button outline" disabled={busy} onClick={() => { setError(''); setInput((old)=>({...old,notificationToken:undefined}));setStep(0); }}><ArrowLeft size={17} /> Edit details</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? copy('Submitting…','पाठवत आहे…') : copy('Submit report','तक्रार पाठवा')} <ArrowRight size={17} /></button></div>
        </form>}

        {step === 2 && receipt && <section className="panel form-panel" aria-labelledby="receipt-title">
          <div className="receipt-check"><Check size={24} /></div>
          <h2 id="receipt-title" ref={stepHeading} tabIndex={-1}>{copy('Report recorded','तक्रार नोंदवली')}</h2>
          <p role="status">{copy('Save both values below to open your private case timeline.','तक्रारीची स्थिती पाहण्यासाठी खालील दोन्ही क्रमांक जतन करा.')}</p>
          {input.notifications && <p className="field-help">WhatsApp updates for this report are simulated.</p>}
          <dl className="receipt-details"><div><dt>{copy('Civic Pulse ID','Civic Pulse क्रमांक')}</dt><dd>{receipt.case.id}</dd></div><div><dt>{copy('Private tracking code','खाजगी ट्रॅकिंग कोड')}</dt><dd>{receipt.code}</dd></div></dl>
          <StatusBadge status={receipt.case.status} />
          <div className="receipt-route"><RoutingNotice route={receipt.case.route} /></div>
          <div className="form-actions"><Link className="button primary" href={`/track?id=${encodeURIComponent(receipt.case.id)}${marathi ? '&lang=mr' : ''}`}>{copy('Track a case','तक्रारीची स्थिती पहा')} <ArrowRight size={17} /></Link></div>
        </section>}
      </div>

      <aside className="form-aside" aria-label="Reporting guidance">
        <section className="panel guidance"><ClipboardList size={23} /><h3>What happens next</h3><p>Your Civic Pulse ID tracks the report from intake through authority updates and resolution.</p></section>
        <section className="panel guidance"><ShieldCheck size={23} /><h3>Demo reporting</h3><p>Use sample details. Pilot locations and authority desks are fictional, and notifications are simulated.</p></section>
      </aside>
    </div>
  </div>;

}

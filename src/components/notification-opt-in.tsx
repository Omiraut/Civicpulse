'use client';

import { useState } from 'react';
import { api, ErrorMessage } from './shared';

export function NotificationOptIn({ channels, onToken, marathi }: {
  channels: ('sms'|'whatsapp')[]; onToken: (token?: string) => void; marathi: boolean;
}) {
  const [phone,setPhone]=useState('');
  const [channel,setChannel]=useState(channels[0]);
  const [code,setCode]=useState('');
  const [consent,setConsent]=useState(false);
  const [state,setState]=useState<'idle'|'sent'|'verified'>('idle');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  function reset() { setState('idle');setCode('');onToken(undefined); }
  async function verify() {
    setBusy(true);setError('');
    try {
      const options=(value:unknown)=>({method:'POST',body:JSON.stringify(value)});
      if (state==='idle') {
        await api('/notifications/start',options({phone}));
        setState('sent');
      } else {
        const result=await api<{token:string}>('/notifications/verify',options({phone,code,channel,consent}));
        setState('verified');onToken(result.token);
      }
    } catch (failure) {setError((failure as Error).message);} finally {setBusy(false);}
  }
  return <fieldset className="operation-block">
    <legend>{marathi ? 'तक्रारीच्या सूचना (ऐच्छिक)' : 'Report updates (optional)'}</legend>
    <div className="field"><label htmlFor="notify-phone">{marathi ? 'मोबाइल क्रमांक' : 'Mobile number'}</label><input id="notify-phone" name="notificationPhone" autoComplete="tel" type="tel" maxLength={16}
      value={phone} onChange={(event)=>{setPhone(event.target.value);reset();}} placeholder="+91…" /></div>
    <div className="field"><label htmlFor="notify-channel">{marathi ? 'सूचना कशा मिळवायच्या' : 'Notification channel'}</label><select id="notify-channel" name="notificationChannel" value={channel} onChange={(event)=>{setChannel(event.target.value as typeof channel);reset();}}>
      {channels.map((entry)=><option key={entry} value={entry}>{entry==='sms' ? 'SMS' : 'WhatsApp'}</option>)}
    </select></div>
    <label className="check-label"><input type="checkbox" name="notificationConsent" checked={consent} onChange={(event)=>{setConsent(event.target.checked);reset();}} />
      {marathi ? 'या तक्रारीच्या सूचना मिळण्यास मी सहमत आहे.' : 'I agree to receive updates about this report. I can stop them from the tracking page.'}</label>
    {state==='sent' && <div className="field"><label htmlFor="notify-code">{marathi ? 'एसएमएस पडताळणी कोड' : 'SMS verification code'}</label><input id="notify-code" name="verificationCode" maxLength={10}
      autoComplete="one-time-code" inputMode="numeric" value={code} onChange={(event)=>setCode(event.target.value)} /></div>}
    {state==='verified' ? <p role="status">{marathi ? 'मोबाइल क्रमांक पडताळला.' : 'Mobile number verified.'}</p>
      : <button type="button" className="button outline button-small" disabled={busy || !consent || !phone || state==='sent' && code.length<4} onClick={()=>void verify()}>
        {state==='sent' ? (marathi ? 'कोड पडताळा' : 'Verify code') : (marathi ? 'एसएमएस कोड पाठवा' : 'Send SMS code')}
      </button>}
    <ErrorMessage message={error} />
  </fieldset>;
}

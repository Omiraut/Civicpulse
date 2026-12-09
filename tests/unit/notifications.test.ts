import { afterEach, expect, it, vi } from 'vitest';
import { enabledChannels, requestVerification, verifyPhone } from '../../src/lib/notifications';

afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});

it('keeps live delivery off by default and uses the verification provider when enabled',async()=>{
  vi.stubEnv('CIVIC_ENABLE_LIVE_NOTIFICATIONS','false');
  expect(enabledChannels()).toEqual([]);
  vi.stubEnv('CIVIC_ENABLE_LIVE_NOTIFICATIONS','true');
  vi.stubEnv('TWILIO_ACCOUNT_SID','test-account');
  vi.stubEnv('TWILIO_AUTH_TOKEN','test-token');
  vi.stubEnv('TWILIO_VERIFY_SERVICE_SID','test-service');
  vi.stubEnv('TWILIO_SMS_FROM','+910000000000');
  vi.stubEnv('CIVIC_DEMO_SECRET','mock-secret-for-unit-tests-at-least-32-characters');
  const fetch=vi.fn().mockResolvedValueOnce(new Response('{}',{status:201}))
    .mockResolvedValueOnce(Response.json({status:'pending'}))
    .mockResolvedValueOnce(Response.json({status:'approved'}));
  vi.stubGlobal('fetch',fetch);
  expect(enabledChannels()).toContain('sms');
  await requestVerification('+911234567890');
  expect(fetch.mock.calls[0][0]).toContain('/Verifications');
  await expect(verifyPhone('+911234567890','123456','sms')).rejects.toThrow('invalid');
  const result=await verifyPhone('+911234567890','123456','sms');
  expect(result.token.split('.')).toHaveLength(2);
});

import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('public dashboard supports filters and fits the viewport', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Community overview' })).toBeVisible();
  const reports = page.getByRole('article').filter({ hasText: 'Reports submitted' }).locator('.metric-value');
  await expect(reports).toHaveText(/^[\d,]+$/);
  const original = await reports.textContent();
  await page.getByRole('combobox', { name: 'Area', exact: true }).selectOption('devgaon');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(reports).not.toHaveText(original ?? '');
  await page.getByText('View activity data', { exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Resolutions' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('citizen reports a case, an officer resolves it with proof, and the citizen confirms', async ({ page }) => {
  await page.goto('/report', { waitUntil: 'networkidle' });
  await page.getByLabel('Description').fill('Garbage is blocking the footpath next to the demo school gate.');
  await page.getByRole('button', { name: 'Use suggestion' }).click();
  await page.getByLabel('Incident area').selectOption('city');
  await page.getByLabel('Simulate WhatsApp updates for this case').check();
  await page.getByRole('button', { name: 'Review report' }).click();
  await expect(page.getByRole('heading', { name: 'Review your report' })).toBeFocused();
  await expect(page.getByText('Suryanagar Municipal Office', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByRole('heading', { name: 'Report recorded' })).toBeVisible();
  const receipt = await page.locator('.receipt-details dd').allTextContents();
  const [id, code] = receipt;
  expect(id).toMatch(/^CP-[A-F0-9]{12}$/);

  await page.getByRole('link', { name: 'Authority desk' }).click();
  await page.getByRole('button', { name: 'Open demo desk' }).click();
  await page.getByRole('button', { name: new RegExp(id) }).click();
  await page.getByLabel('Action', { exact: true }).selectOption('acknowledge');
  await page.getByRole('button', { name: 'Save update' }).click();
  await expect(page.getByText('Case update saved.')).toBeVisible();
  await page.getByLabel('Action', { exact: true }).selectOption('start');
  await page.getByRole('button', { name: 'Save update' }).click();
  await expect(page.getByText('The desk started working on the case.')).toBeVisible();
  await page.getByLabel('Action', { exact: true }).selectOption('resolve');
  await page.getByLabel('Update note').fill('The sanitation team cleared the footpath.');
  await page.getByRole('button', { name: 'Save update' }).click();
  await expect(page.getByRole('form', { name: 'Update case' }).getByRole('alert')).toHaveText(/Include a proof photo or an official action reference/);
  await page.getByLabel('Official action reference').fill('DEMO-WORK-42');
  await page.getByRole('button', { name: 'Save update' }).click();
  await expect(page.getByText('Action reference: DEMO-WORK-42')).toBeVisible();

  await page.getByRole('link', { name: 'Track a case' }).click();
  await page.getByLabel('Civic Pulse ID').fill(id);
  await page.getByLabel('Private tracking code').fill(code);
  await page.getByRole('button', { name: 'Find case' }).click();
  await expect(page.getByText('Action reference: DEMO-WORK-42')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm resolution' }).click();
  await page.getByRole('button', { name: 'Save response' }).click();
  await expect(page.getByText('Citizen confirmed the resolution.')).toBeVisible();
});

test('API routes using PostGIS, deduplicates retries, and protects case details', async ({ request }) => {
  const directory = await request.get('/api/v1/directory');
  expect(directory.status()).toBe(200);
  const catalog = await directory.json();
  expect(catalog.pilot).toMatchObject({ mode: 'exercise' });
  const input = { description: 'This street light is out next to the village hall', coordinates: { lat: 18.46, lng: 73.8 } };
  const preview = await request.post('/api/v1/routing/preview', { data: input });
  expect(preview.status()).toBe(200);
  expect(await preview.json()).toMatchObject({ kind: 'assigned', area: 'devgaon', desk: 'devgaon', version: catalog.pilot.version });

  const ambiguous = await request.post('/api/v1/routing/preview', { data: { ...input, coordinates: { lng: 73.84, lat: 18.49 } } });
  expect(await ambiguous.json()).toMatchObject({ kind: 'review', area: null, desk: 'district' });

  const headers = { 'Idempotency-Key': randomUUID() };
  const first = await request.post('/api/v1/cases', { headers, data: input });
  expect(first.status()).toBe(201);
  const created = await first.json();
  const second = await request.post('/api/v1/cases', { headers, data: input });
  expect(second.status()).toBe(200);
  expect(await second.json()).toMatchObject({ case: { id: created.case.id }, code: created.code });
  expect((await request.post('/api/v1/cases', { headers, data: { ...input, location: 'Changed' } })).status()).toBe(409);
  expect((await request.post('/api/v1/cases/lookup', { data: { id: created.case.id, code: 'wrong-code' } })).status()).toBe(404);
  expect((await request.get('/api/v1/officer/cases')).status()).toBe(401);
  expect((await request.post('/api/v1/demo/session', { data: { desk: 'municipal' } })).status()).toBe(200);
  expect((await request.get(`/api/v1/officer/cases/${created.case.id}`)).status()).toBe(404);
  expect((await request.post('/api/v1/demo/session', { data: { desk: 'devgaon' } })).status()).toBe(200);
  const action = { action: 'acknowledge', version: 1 };
  expect((await request.patch(`/api/v1/officer/cases/${created.case.id}`, { data: action })).status()).toBe(200);
  expect((await request.patch(`/api/v1/officer/cases/${created.case.id}`, { data: action })).status()).toBe(409);

  const summary = await request.get('/api/v1/public/summary');
  expect(summary.status()).toBe(200);
  const publicPayload = await summary.text();
  expect(publicPayload).not.toContain(created.case.id);
  expect(publicPayload).not.toContain(input.description);
  expect(publicPayload).not.toContain(created.code);
});

test('police referral gives official filing instructions and access to emergency assistance', async ({ page }) => {
  await page.goto('/report', { waitUntil: 'networkidle' });
  await expect(page.getByRole('link', { name: 'Call 112', exact: true })).toHaveAttribute('href', 'tel:112');
  await page.getByLabel('Description').fill('I need to report a stolen vehicle through official police services.');
  await page.getByLabel('Issue type').selectOption('police');
  await page.getByLabel('Address or landmark').fill('Near the demo market');
  await page.getByRole('button', { name: 'Review report' }).click();
  await expect(page.getByText('File with the official authority')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open official channel' })).toHaveAttribute('href', 'https://digitalpolice.gov.in/');
});

test('district desk corrects a location and links a duplicate at the receiving office', async ({ request }) => {
  const description = 'Garbage is blocking the lane near the demo community hall.';
  const create = async (data: object) => {
    const response = await request.post('/api/v1/cases', {
      data: { description, ...data }, headers: { 'Idempotency-Key': randomUUID() },
    });
    expect(response.status()).toBe(201);
    return (await response.json()).case as { id: string; version: number; status: string };
  };
  const first = await create({ location: 'Near the demo community hall' });
  const existing = await create({ area: 'navapur' });
  expect(first.status).toBe('review');
  await request.post('/api/v1/demo/session', { data: { desk: 'district' } });
  const transferred = await request.patch(`/api/v1/officer/cases/${first.id}`, {
    data: { action: 'transfer', version: first.version, target: 'navapur', note: 'Confirmed the correct village boundary.' },
  });
  expect(transferred.status()).toBe(200);
  expect(await transferred.json()).toMatchObject({ desk: 'navapur', area: 'navapur', status: 'submitted' });
  await request.post('/api/v1/demo/session', { data: { desk: 'navapur' } });
  const linked = await request.patch(`/api/v1/officer/cases/${first.id}`, {
    data: { action: 'link_duplicate', version: first.version + 1, target: existing.id, note: 'Reports describe the same obstruction.' },
  });
  expect(linked.status()).toBe(200);
  expect(await linked.json()).toMatchObject({ duplicateOf: existing.id, status: 'duplicate' });
});

test('citizen can switch to Marathi and restore a local draft', async ({ page }) => {
  await page.goto('/report?lang=mr', { waitUntil:'networkidle' });
  await expect(page.getByRole('heading',{ name:'तक्रार नोंदवा' })).toBeVisible();
  await page.locator('#description').fill('वाचनालयाजवळ दोन पथदिवे बंद आहेत.');
  await page.getByRole('button',{ name:'या उपकरणावर मसुदा जतन करा' }).click();
  await page.reload({ waitUntil:'networkidle' });
  await page.getByRole('button',{ name:'मसुदा उघडा' }).click();
  await expect(page.locator('#description')).toHaveValue('वाचनालयाजवळ दोन पथदिवे बंद आहेत.');
});

test('duplicate suggestions stay scoped to the authorized desk', async ({ request }) => {
  const data = { description:'The demo streetlight has stopped working.', category:'lights',area:'city',location:`Demo lane ${randomUUID()}` };
  const first=await request.post('/api/v1/cases',{headers:{'idempotency-key':randomUUID()},data});
  const second=await request.post('/api/v1/cases',{headers:{'idempotency-key':randomUUID()},data});
  expect(first.status()).toBe(201);expect(second.status()).toBe(201);
  const a=await first.json(), b=await second.json();
  await request.post('/api/v1/demo/session',{data:{desk:'devgaon'}});
  expect(await (await request.get(`/api/v1/officer/similar/${a.case.id}`)).json()).toEqual([]);
  await request.post('/api/v1/demo/session',{data:{desk:'municipal'}});
  expect(await (await request.get(`/api/v1/officer/similar/${a.case.id}`)).json()).toEqual(
    expect.arrayContaining([expect.objectContaining({id:b.case.id})]));
});

test('staff administer an exercise revision, accept an invitation and record a receipt', async ({ page, request, browser, isMobile }) => {
  const email=process.env.CIVIC_TEST_ADMIN_EMAIL;
  const password=process.env.CIVIC_TEST_ADMIN_PASSWORD;
  test.skip(isMobile || !email || !password,'One desktop run uses a configured test administrator.');
  const origin=process.env.CIVIC_TEST_URL ?? 'http://127.0.0.1:3000';
  expect((await request.get('/api/v1/admin/staff')).status()).toBe(403);
  await page.goto('/staff',{waitUntil:'networkidle'});
  await page.getByLabel('Work email').fill(email!);
  await page.getByLabel('Password',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Pilot administration'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Staff accounts'})).toBeVisible();
  const admin=page.request;
  const [activeReply,draftReply]=await Promise.all([admin.get('/api/v1/directory'),admin.get('/api/v1/admin/catalog')]);
  const active=await activeReply.json(), original=await draftReply.json();
  const candidate={...original.catalog,version:`test-${randomUUID().slice(0,8)}`};
  const saved=await admin.post('/api/v1/admin/catalog',{data:{ version:original.version,catalog:candidate }});
  expect(saved.status()).toBe(200);
  const revised=await saved.json();
  try {
    const route=await admin.post('/api/v1/admin/catalog/preview',{data:{description:'The demo streetlight has stopped working.',area:'city'}});
    expect(await route.json()).toMatchObject({desk:'municipal',version:candidate.version});
    const published=await admin.post('/api/v1/admin/catalog/publish',{data:{version:revised.version}});
    expect(published.status()).toBe(200);
    await expect.poll(async()=> (await (await admin.get('/api/v1/directory')).json()).pilot.version).toBe(candidate.version);
  } finally {
    const oldCatalog={...original.catalog,version:active.pilot.version};
    const reset=await admin.post('/api/v1/admin/catalog',{data:{version:revised.version,catalog:oldCatalog}});
    expect(reset.status()).toBe(200);
    expect((await admin.post('/api/v1/admin/catalog/publish',{data:{version:(await reset.json()).version}})).status()).toBe(200);
  }
  const target=await admin.post('/api/v1/admin/targets',{data:{desk:'municipal',category:'lights',acknowledgmentHours:24,resolutionHours:72}});
  expect(target.status()).toBe(200);
  const tokenResponse=await admin.post('/api/v1/admin/staff',{data:{
    name:'Test desk officer',email:`civic-test-${randomUUID()}@example.com`,role:'officer',desk:'municipal',duty:'backup',
  }});
  expect(tokenResponse.status()).toBe(201);
  const {token}=await tokenResponse.json();
  const context=await browser.newContext({baseURL:origin});
  const officer=context.request;
  let staffId:string|undefined;
  try {
    const activated=await officer.post('/api/v1/staff/accept',{data:{token,password:'test-only-long-invitation-password!'}});
    expect(activated.status()).toBe(200);
    const account=await activated.json();staffId=account.id;
    expect(account).toMatchObject({desk:'municipal',duty:'backup'});
    expect((await officer.get('/api/v1/admin/staff')).status()).toBe(403);
    const assisted=await officer.post('/api/v1/cases/assisted',{headers:{'idempotency-key':randomUUID()},data:{
      description:'The demo streetlight has stopped working.',area:'city',category:'lights',
    }});
    expect(assisted.status()).toBe(201);
    const receipt=await assisted.json();
    expect(receipt.case.deadlines.acknowledgment).toBeTruthy();
    const acknowledgment=await officer.patch(`/api/v1/officer/cases/${receipt.case.id}`,{data:{
      version:receipt.case.version,action:'acknowledge',authorityReceipt:'MUNIC-TEST-42',
    }});
    expect(acknowledgment.status()).toBe(200);
    expect(await acknowledgment.json()).toMatchObject({authorityReceipt:'MUNIC-TEST-42',deadlines:{acknowledged:true}});
    const stopped=await request.post('/api/v1/notifications/stop',{data:{id:receipt.case.id,code:receipt.code}});
    expect(stopped.status()).toBe(200);
    const month=new Date().toISOString().slice(0,7);
    const report=await admin.get(`/api/v1/admin/reports?month=${month}`);
    expect(report.status()).toBe(200);
    expect(await report.text()).toContain('median_ack_hours');
    expect(await (await admin.get('/api/v1/admin/audit')).json()).toEqual(expect.arrayContaining([expect.objectContaining({action:'assisted_intake'})]));
  } finally {
    if (staffId) {
      await admin.delete(`/api/v1/admin/staff/${staffId}`);
      expect(await (await officer.get('/api/v1/staff/session')).json()).toBeNull();
    }
    await context.close();
  }
});

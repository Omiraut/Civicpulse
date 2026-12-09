# Operating the Civic Pulse exercise

Apply the database update with `pnpm db:setup`, then restart the web app and worker. The migration preserves existing cases and published catalog revisions.

## Staff and administration

Create an administrator from a trusted terminal. Enter a unique password of at least 12 characters and pass it through standard input.

```bash
read -rsp 'New administrator password: ' CIVIC_INITIAL_PASSWORD
printf '%s' "$CIVIC_INITIAL_PASSWORD" | pnpm staff:admin admin@example.org 'District administrator'
unset CIVIC_INITIAL_PASSWORD
```

- Use **Staff sign-in** in the footer to open the staff workspace. Administrators issue one-time invitation codes from **Pilot administration** and share each code privately with its recipient.
- Assign officers to a desk with primary or backup duty. Both roles at that desk receive queue access. The recent staff activity log shows invitations, reads, case actions, publishing, and exports.
- In **Routing catalog**, add or update areas, desks, and rules. The structured forms update the same JSON editor. Increment the catalog version, validate and save, preview a sample report, then publish. Exercise-mode changes go live without redeployment. Proposals can be saved for review. Existing case assignments remain in place.
- Set acknowledgment and resolution hours by desk and category. Targets apply on assignment or transfer. The worker creates a reminder within one hour of the due time and an escalation at the deadline. The review desk and administrators can see district escalations. Staff see alerts in their queues.
- Set `CIVIC_DISABLE_DEMO_DESKS=true` for a restricted staff exercise. Use only fictional reports and test identities until the organization approves real intake and data handling.

## Resident and officer workflows

Residents can switch the reporting and tracking screens to Marathi. The report form can save or restore a text draft on the current device, including while a loaded form is offline. It leaves attachments, precise coordinates, and messaging credentials out of the draft. Staff can open **Assisted intake** to report on behalf of a resident and record the intake under their staff account.

Officers can view possible duplicates in the same area, category, and assigned desk. A matching saved landmark or a pin within 150 metres can suggest a duplicate. The officer decides whether to link it. The public dashboard shows area and category totals for groups with at least five distinct civic incidents. It omits case details and pins.

An officer can record an official receipt when acknowledging a report. Citizens can see that receipt in their tracking timeline. It is an officer-entered reference.

District administrators can download monthly CSV reports with grouped counts, median acknowledgment and resolution times, overdue cases, and disputes. The CSV omits resident details.

## Optional live citizen messaging

Enable live sends only in an approved environment with an authorized Twilio account. Configure `CIVIC_ENABLE_LIVE_NOTIFICATIONS=true`, the account SID and auth token, and an SMS-capable Verify service. Configure `TWILIO_SMS_FROM` for SMS. For WhatsApp, configure a `whatsapp:` sender and an approved content template with variable 1 for case ID and variable 2 for status. Credentials belong in the environment.

Citizens explicitly consent and verify their phone with a one-time SMS code before opting in. The tracking screen can stop future updates. The worker records provider acceptance and the provider reference. Acceptance does not prove handset delivery. Ambiguous sends are marked for review to avoid retrying a message that the provider might already have accepted. Provider acceptance and state live in the notification outbox. The demo defaults to simulation.

## Verification

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

Set `CIVIC_TEST_ADMIN_EMAIL` and `CIVIC_TEST_ADMIN_PASSWORD` to exercise the privileged browser test with a disposable administrator on a test database. The test publishes and restores an exercise revision and creates a disposable officer account. Leave live messaging disabled on that database.

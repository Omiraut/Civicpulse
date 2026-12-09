# Civic Pulse

Civic Pulse is a working demonstration of a central complaint intake and tracking service. The pilot dataset covers a fictional municipality and two fictional Gram Panchayats.

## Run the demo

Use Node.js 22 or newer and pnpm. Create a local configuration with a generated session secret.

```sh
pnpm install
cp .env.example .env
node -e "const fs=require('node:fs');const c=require('node:crypto');fs.writeFileSync('.env',fs.readFileSync('.env','utf8').replace(/^CIVIC_DEMO_SECRET=.*$/m,'CIVIC_DEMO_SECRET='+c.randomBytes(32).toString('hex')))"
```

Start the PostgreSQL/PostGIS database with `docker compose up -d --wait db`, or point `DATABASE_URL` to an existing PostgreSQL instance with PostGIS available.

Then initialize the schema and fictional seed data. Keep the worker and Next.js running in separate terminals.

```sh
pnpm db:setup
pnpm worker
pnpm dev --hostname 0.0.0.0 --port 3000
```

| Route | Workflow |
| --- | --- |
| `/` | Public complaint totals, resolution breakdown, trends, categories, and response times |
| `/report` | Complaint intake, category suggestions, routing preview, and receipt |
| `/track` | Private complaint timeline and citizen response |
| `/authority` | Demo desk queue, acknowledgment, transfers, duplicate linking, and evidence-backed resolution |

The sample tracking case is **CP-1042** with tracking code **DEMO42**. To exercise the entire workflow, create a new public-works or civic issue, save its receipt, and open the recorded desk. A complaint marked resolved appears in its private timeline with its evidence and can be confirmed or disputed by the citizen.

## API, database, and tests

- [OpenAPI contract](docs/openapi.yaml)
- [Database schema](db/schema.sql) and [demo fixtures](db/demo-data.ts)
- [Test coverage and manual scenarios](docs/test-cases.md)
- [Staff administration and operations](docs/pilot-operations.md)
- [District pilot setup](docs/pilot-setup.md) and [proposed catalog template](pilot/proposal.example.json)
- [Executive briefing](docs/civic-pulse-executive-briefing.pdf) and [meeting walkthrough](docs/executive-demo.md)

The web application validates intake and updates with Zod. PostGIS matches a confirmed incident pin to the pilot boundaries. A database transaction records each change to the case, timeline, and notification outbox. The worker supports optional verified SMS and WhatsApp delivery, logs default simulated notifications, and periodically refreshes a set of public aggregates. Public queries read those aggregates without returning case identifiers, descriptions, or evidence.

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Playwright uses the running demo and writes synthetic cases. Set `CIVIC_TEST_URL` to use a different base URL or `CIVIC_CHROMIUM` to use an installed Chromium binary.

## Configure a pilot

The running exercise reads [a versioned catalog](pilot/catalog.json). Prepare a separate proposed catalog for a prospective district using the proposal template. Check it without changing the running demo with `pnpm pilot:validate path/to/proposal.json`. Use the staff administration workspace to preview and publish exercise revisions, or use the catalog file to initialize a database. The pilot setup guide describes safe revisions and the review needed for a live deployment.

## Live pilot boundaries

The demo uses fictional jurisdictions and open demo desk selection, with data retained in the demo database. Enter sample details only. Before collecting real reports, add verified department accounts, citizen identity verification, approved authority integrations, approved WhatsApp templates and subscriptions, private object storage with evidence scanning, and formal review of privacy, data retention, and reporting thresholds. For a live pilot, use a managed PostgreSQL/PostGIS database and verify the actual partner routing and coverage data.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS area_boundaries (
  id text PRIMARY KEY,
  boundary geometry(MultiPolygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS area_boundary_spatial ON area_boundaries USING gist (boundary);

CREATE TABLE IF NOT EXISTS cases (
  id text PRIMARY KEY,
  code_hash text NOT NULL,
  request_key uuid UNIQUE,
  request_hash text,
  incident_id text NOT NULL REFERENCES cases(id),
  status text NOT NULL CHECK (status IN ('review','submitted','acknowledged','in_progress','needs_info','resolved','confirmed','reopened','referred','duplicate')),
  version integer NOT NULL DEFAULT 1,
  description text NOT NULL,
  category text NOT NULL,
  area text REFERENCES area_boundaries(id),
  desk text,
  route jsonb NOT NULL,
  location text,
  coordinates geometry(Point, 4326),
  image text,
  notifications boolean NOT NULL DEFAULT false,
  official_reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cases_desk_created ON cases (desk, created_at DESC);
CREATE INDEX IF NOT EXISTS cases_incident ON cases (incident_id);
CREATE INDEX IF NOT EXISTS cases_created_at ON cases (created_at);

CREATE TABLE IF NOT EXISTS case_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases(id),
  status text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL,
  proof_reference text,
  proof_image text
);
CREATE INDEX IF NOT EXISTS case_events_case ON case_events (case_id, id);

CREATE TABLE IF NOT EXISTS outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases(id),
  kind text NOT NULL,
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS outbox_pending ON outbox (id) WHERE processed_at IS NULL;

CREATE TABLE IF NOT EXISTS demo_deliveries (
  outbox_id bigint PRIMARY KEY REFERENCES outbox(id),
  audience text NOT NULL,
  outcome text NOT NULL DEFAULT 'simulated',
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public_snapshot (
  id integer PRIMARY KEY CHECK (id = 1),
  updated_at timestamptz NOT NULL,
  facts jsonb NOT NULL
);

DO $$
BEGIN
  IF (
    SELECT postgis_typmod_type(a.atttypmod)
    FROM pg_attribute a
    WHERE a.attrelid = 'area_boundaries'::regclass AND a.attname = 'boundary'
  ) = 'Polygon' THEN
    ALTER TABLE area_boundaries ALTER COLUMN boundary TYPE geometry(MultiPolygon, 4326)
      USING ST_Multi(boundary);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS pilot_catalog_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  pilot_id text NOT NULL,
  version text NOT NULL,
  fingerprint text NOT NULL,
  activated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pilot_catalog_revisions (
  version text PRIMARY KEY,
  fingerprint text NOT NULL,
  catalog jsonb NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','officer')),
  desk text,
  duty text NOT NULL DEFAULT 'primary' CHECK (duty IN ('primary','backup')),
  password_hash text,
  invite_hash text UNIQUE,
  invite_expires timestamptz,
  active boolean NOT NULL DEFAULT true,
  CHECK ((role = 'admin') = (desk IS NULL))
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  token_hash text PRIMARY KEY,
  staff_id uuid NOT NULL REFERENCES staff_accounts(id),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS staff_sessions_staff_idx ON staff_sessions(staff_id);

CREATE TABLE IF NOT EXISTS staff_auth_attempts (
  scope text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_id uuid REFERENCES staff_accounts(id),
  action text NOT NULL,
  subject text,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pilot_draft (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  catalog jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS service_targets (
  desk text NOT NULL,
  category text NOT NULL,
  acknowledgment_hours integer NOT NULL CHECK (acknowledgment_hours BETWEEN 1 AND 720),
  resolution_hours integer NOT NULL CHECK (resolution_hours BETWEEN acknowledgment_hours AND 2160),
  PRIMARY KEY (desk, category)
);

ALTER TABLE cases ADD COLUMN IF NOT EXISTS acknowledgment_due timestamptz;
ALTER TABLE cases ADD COLUMN IF NOT EXISTS resolution_due timestamptz;
ALTER TABLE cases ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;
ALTER TABLE cases ADD COLUMN IF NOT EXISTS assisted_by uuid REFERENCES staff_accounts(id);
ALTER TABLE cases ADD COLUMN IF NOT EXISTS authority_receipt text;
ALTER TABLE cases ADD COLUMN IF NOT EXISTS notification_phone text;
ALTER TABLE cases ADD COLUMN IF NOT EXISTS notification_channel text CHECK (notification_channel IN ('sms','whatsapp'));

CREATE TABLE IF NOT EXISTS service_alerts (
  case_id text NOT NULL REFERENCES cases(id),
  desk text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('acknowledgment','resolution')),
  level text NOT NULL CHECK (level IN ('reminder','escalation')),
  due_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, kind, level, due_at)
);

ALTER TABLE outbox ADD COLUMN IF NOT EXISTS status_snapshot text;
ALTER TABLE outbox ADD COLUMN IF NOT EXISTS delivery_state text;
ALTER TABLE outbox ADD COLUMN IF NOT EXISTS delivery_reference text;

CREATE TABLE IF NOT EXISTS consumed_notification_grants (
  token_hash text PRIMARY KEY,
  used_at timestamptz NOT NULL DEFAULT now()
);

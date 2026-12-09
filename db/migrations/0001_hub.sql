-- Lead hub: many clients in one D1 database. Every data row carries client_id.
-- Tables are prefixed hub_ so they can live next to other projects' tables in a shared database.
-- Times are ISO-8601 UTC strings (new Date().toISOString()), so text order = time order.
-- Idempotent: CREATE ... IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS hub_clients (
  id           TEXT PRIMARY KEY,               -- slug, e.g. 'blossom'
  name         TEXT NOT NULL,                  -- display name, e.g. 'Blossom'
  site_url     TEXT,
  api_key_tag  TEXT UNIQUE,                    -- HMAC of the connector API key (the key itself is never stored)
  key_created_at TEXT,
  notify_to    TEXT,                           -- comma-separated e-mail recipients of new leads
  mail_from    TEXT,                           -- e.g. '"Blossom - פניות" <leads@mail.example.com>'
  pages        TEXT,                           -- JSON [{key, path, label}] campaign pages to label
  dedupe_site_mail INTEGER NOT NULL DEFAULT 1, -- skip recipients the site's own form e-mail already reached
  mail_key_env TEXT,                           -- name of the Pages secret with this client's Resend key (NULL = RESEND_API_KEY)
  mail_daily_cap INTEGER NOT NULL DEFAULT 20,  -- max e-mails (recipients) per UTC day for this client; over it = panel only
  non_lead_forms TEXT,                         -- JSON [form name or id]: kept in the panel as 'other', no e-mail, not in lead stats
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL,
  updated_at   TEXT
);

-- Panel users. Login is by password only: pw_tag (HMAC of the password) is unique.
-- client_id NULL = agency user (sees and manages every client).
CREATE TABLE IF NOT EXISTS hub_users (
  id           TEXT PRIMARY KEY,               -- uuid
  client_id    TEXT,
  name         TEXT NOT NULL,
  pw_tag       TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_hub_users_client ON hub_users (client_id);

CREATE TABLE IF NOT EXISTS hub_leads (
  id           TEXT PRIMARY KEY,               -- uuid
  client_id    TEXT NOT NULL,
  ext_id       TEXT NOT NULL,                  -- connector event id (idempotency: retries never duplicate)
  created_at   TEXT NOT NULL,                  -- when it happened: submitted_at if valid, else received by the hub
  submitted_at TEXT,                           -- sent on the site (the connector may deliver later from its queue)
  source       TEXT NOT NULL DEFAULT 'form',   -- connector, e.g. 'elementor'
  kind         TEXT NOT NULL DEFAULT 'lead',   -- 'lead' | 'other' (forms listed in hub_clients.non_lead_forms, e.g. job applications)
  form_id      TEXT,
  form_name    TEXT,
  name         TEXT,
  phone        TEXT,
  email        TEXT,
  fields       TEXT NOT NULL,                  -- JSON [{id, label, type, value}] — every field of the form
  page_url     TEXT,
  page_path    TEXT,                           -- decoded path, no query
  page_title   TEXT,
  page_key     TEXT,                           -- matched campaign page key (hub_clients.pages), NULL = rest of site
  landing_page TEXT,                           -- first entry page incl. query string (path or full URL)
  referrer     TEXT,
  utm_source   TEXT,
  utm_medium   TEXT,
  utm_campaign TEXT,
  utm_term     TEXT,
  utm_content  TEXT,
  gclid        TEXT,
  device       TEXT,                           -- 'mobile' | 'tablet' | 'desktop'
  is_test      INTEGER NOT NULL DEFAULT 0,
  site_notified TEXT,                          -- recipients the site's own form e-mail reached (from the connector)
  mail_status  TEXT,                           -- 'sent' | 'skipped:<why>' | 'failed:<why>'
  status       TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'talked', 'closed')),
  note         TEXT,
  updated_at   TEXT,
  UNIQUE (client_id, ext_id)
);
CREATE INDEX IF NOT EXISTS idx_hub_leads_client ON hub_leads (client_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_leads_status ON hub_leads (client_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_leads_kind ON hub_leads (client_id, kind, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_leads_campaign ON hub_leads (client_id, utm_campaign);
CREATE INDEX IF NOT EXISTS idx_hub_leads_page ON hub_leads (client_id, page_key, created_at);

CREATE TABLE IF NOT EXISTS hub_clicks (
  id           TEXT PRIMARY KEY,
  client_id    TEXT NOT NULL,
  ext_id       TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  clicked_at   TEXT,
  kind         TEXT NOT NULL DEFAULT 'whatsapp',
  link         TEXT,
  page_url     TEXT,
  page_path    TEXT,
  page_title   TEXT,
  page_key     TEXT,
  landing_page TEXT,
  referrer     TEXT,
  utm_source   TEXT,
  utm_medium   TEXT,
  utm_campaign TEXT,
  utm_term     TEXT,
  utm_content  TEXT,
  gclid        TEXT,
  device       TEXT,
  is_test      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (client_id, ext_id)
);
CREATE INDEX IF NOT EXISTS idx_hub_clicks_client ON hub_clicks (client_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_clicks_campaign ON hub_clicks (client_id, utm_campaign);
CREATE INDEX IF NOT EXISTS idx_hub_clicks_page ON hub_clicks (client_id, page_key, created_at);

-- Throttling: key = "<scope>:<id>", ts = epoch ms. Rows older than a day are pruned.
CREATE TABLE IF NOT EXISTS hub_rate_hits (
  key TEXT NOT NULL,
  ts  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hub_rate_hits_key ON hub_rate_hits (key, ts);
CREATE INDEX IF NOT EXISTS idx_hub_rate_hits_ts ON hub_rate_hits (ts);

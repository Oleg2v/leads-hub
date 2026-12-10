-- Israelevitz landings → hub (client "israelevitz"): copies leads and WhatsApp clicks that the
-- landings' own forwarding (functions/_lib/hub.ts in Oleg2v/israelevitz-landings) did not deliver.
-- Both landings write to the same D1 database as the hub (tables leads / clicks), so this runs
-- inside that database:
--
--   wrangler d1 execute lp-preview-j5v1-db --remote --file scripts/israelevitz-sync.sql
--   (or paste it into the D1 console / the D1 query API)
--
-- What is copied
--   * rows the forwarding marked failed (hub_status 'failed:%'), e.g. the hub was down for a while;
--   * rows from before forwarding went live (hub_status NULL, created before the landing's
--     go-live: design 2026-12-10 12:22:19Z, architect 2026-12-10 12:33:08Z, plus 10 minutes
--     while the new version rolled out).
--   NULL rows after that are preview/branch traffic (no hub settings there) and are left alone.
-- Never copied
--   * test traffic: hub_status 'test:%', names that say test (בדיק / טסט / test), 050-0000000-style
--     phones, and the launch QA listed by id below.
-- Safe to run again: the hub keeps one row per (client_id, ext_id) and INSERT OR IGNORE skips
-- what is already there. Copied rows get hub_status 'synced' on the landing side.
-- Labels: page_key follows the hub's campaign pages for the client
--   (https://israelevitz-design.pages.dev/ | עיצוב פנים, https://israelevitz-architect.pages.dev/ | אדריכל מורשה היתר);
--   like the landings themselves, the address is built from the row's `landing` field.

INSERT OR IGNORE INTO hub_leads (
  id, client_id, ext_id, created_at, submitted_at, source, kind, form_id, form_name,
  name, phone, email, fields, page_url, page_path, page_title, page_key,
  landing_page, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid,
  device, is_test, site_notified, mail_status, status, note, updated_at
)
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-a'
        || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  'israelevitz', l.id, l.created_at, l.created_at, 'landing', 'lead', 'lead-form', NULL,
  l.name, l.phone, NULL,
  json_array(
    json_object('id', 'name', 'label', 'שם', 'type', 'text', 'value', l.name),
    json_object('id', 'phone', 'label', 'טלפון', 'type', 'tel', 'value', l.phone)
  ),
  'https://israelevitz-' || l.landing || '.pages.dev' || COALESCE(l.page, '/'),
  CASE WHEN instr(COALESCE(l.page, '/'), '?') > 0 THEN substr(l.page, 1, instr(l.page, '?') - 1) ELSE COALESCE(l.page, '/') END,
  NULL,
  'israelevitz-' || l.landing,
  l.landing_page, l.referrer, l.utm_source, l.utm_medium, l.utm_campaign, l.utm_term, l.utm_content, l.gclid,
  l.device, 0, NULL, NULL,
  CASE WHEN l.status IN ('new', 'talked', 'closed') THEN l.status ELSE 'new' END,
  l.note, l.updated_at
FROM leads l
WHERE l.landing IN ('design', 'architect')
  AND (l.hub_status LIKE 'failed:%'
       OR (l.hub_status IS NULL AND l.created_at < CASE l.landing
             WHEN 'design' THEN '2026-12-10T12:32:19Z'
             ELSE '2026-12-10T12:43:08Z' END))
  AND COALESCE(l.hub_status, '') NOT LIKE 'test:%'
  AND l.name NOT LIKE '%בדיק%' AND l.name NOT LIKE '%טסט%' AND lower(l.name) NOT LIKE '%test%'
  AND l.phone NOT GLOB '05[0-9]0000000'
  AND l.id NOT IN ('ff22b0fc-3a55-42d6-841d-3e4eb87968fe');  -- "בדיקת מדידה — לא ליצור קשר", 2026-12-10 (measurement test)

INSERT OR IGNORE INTO hub_clicks (
  id, client_id, ext_id, created_at, clicked_at, kind, link, page_url, page_path, page_title, page_key,
  landing_page, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, device, is_test
)
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-a'
        || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  'israelevitz', c.id, c.created_at, c.created_at, c.kind, NULL,
  'https://israelevitz-' || c.landing || '.pages.dev' || COALESCE(c.page, '/'),
  CASE WHEN instr(COALESCE(c.page, '/'), '?') > 0 THEN substr(c.page, 1, instr(c.page, '?') - 1) ELSE COALESCE(c.page, '/') END,
  NULL,
  'israelevitz-' || c.landing,
  c.landing_page, c.referrer, c.utm_source, c.utm_medium, c.utm_campaign, c.utm_term, c.utm_content, c.gclid, c.device, 0
FROM clicks c
WHERE c.landing IN ('design', 'architect')
  AND (c.hub_status LIKE 'failed:%'
       OR (c.hub_status IS NULL AND c.created_at < CASE c.landing
             WHEN 'design' THEN '2026-12-10T12:32:19Z'
             ELSE '2026-12-10T12:43:08Z' END))
  AND COALESCE(c.hub_status, '') NOT LIKE 'test:%'
  AND c.id NOT IN ('a40eb132-8ba5-4556-b77a-16344a3d2654',   -- launch QA, design, 2026-12-08 11:31Z
                   '4ec98f42-8823-4ef1-81ab-668ecb9d3fbe');  -- launch QA, design, 2026-12-08 11:32Z

-- Mark what the hub now holds, so the next run (and anyone reading the landing table) can see it.
UPDATE leads SET hub_status = 'synced'
WHERE landing IN ('design', 'architect')
  AND (hub_status IS NULL OR hub_status LIKE 'failed:%')
  AND id IN (SELECT ext_id FROM hub_leads WHERE client_id = 'israelevitz');

UPDATE clicks SET hub_status = 'synced'
WHERE landing IN ('design', 'architect')
  AND (hub_status IS NULL OR hub_status LIKE 'failed:%')
  AND id IN (SELECT ext_id FROM hub_clicks WHERE client_id = 'israelevitz');

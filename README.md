# Leads Hub

A multi-client lead system for an agency: one panel, many client websites.
Each client has its own API key (for its website connector), its own owner password and its own data.
The agency password sees and manages every client. The panel is in Hebrew (RTL) and works on a phone.

```
client website ──(connector: WordPress plugin)──► /api/v1/lead, /api/v1/click ──► D1 (shared, client_id)
                                                                              └─► e-mail alert (Resend)
panel  https://<project>.pages.dev/   agency + client owners log in with a password
```

## What it captures

* **Form leads** – every successful Elementor Pro form submission with all its fields, the page (URL, title,
  campaign-page label), UTM tags, gclid, first landing page, external referrer, device and time.
* **WhatsApp clicks** – clicks on `wa.me` / `api.whatsapp.com` / `web.whatsapp.com` / `whatsapp://` links, with the same attribution.
* **Campaign pages** – per client list of paths (e.g. `/lp_v2/`); leads and clicks are labelled with the page, the rest is "שאר האתר".
  A line with a full URL (`https://lp.example.com/ | label`) matches on that host only (and its preview subdomains);
  with the path `/` it covers that whole host. That is how landings on separate domains, all at `/`, get their own labels.
* **Non-lead forms** – forms named in the client's settings (e.g. a job application form) are kept in the panel as "other":
  no e-mail alert, not counted in lead stats.
* **Test traffic** – open a page with `?klc_test=1`: leads and clicks from that browser for 24 hours are marked as tests,
  shown with a badge, left out of the stats, and their e-mail subject starts with `[בדיקה]`.

## Panel

Cloudflare Pages + Pages Functions (`panel/`), one shared D1 database (all tables `hub_*`, every row has `client_id`).

* Leads: status (חדש / דיברנו / נסגרה עסקה), note, filters (dates, status, page, kind), CSV export, details per lead.
* WhatsApp clicks list, stats by page and by campaign.
* `/admin` (agency only): clients, campaign pages, alert recipients and sender, daily e-mail cap, per-client Resend key,
  API key and owner password (shown once), agency password.
* Security: HMAC-tagged passwords and API keys (never stored in clear), signed session cookie (ends when the password changes),
  same-origin checks, login/API throttling, strict CSP with nonces, `noindex`.

### E-mail alerts

Sent through Resend from the address set per client (e.g. `"Blossom - פניות" <leads@mail.example.com>`).

* No duplicates: the connector reports which addresses the form's own Elementor e-mail already reached; those are skipped
  (when every recipient was reached, no alert is sent: `skipped:site_mail`).
* Budget: `mail_daily_cap` per client (default 20 recipients a UTC day) and `MAIL_DAILY_CAP_TOTAL` for the whole hub (60).
  Over the cap the lead is still saved; only the e-mail is skipped. The outcome is shown in each lead's details.
* A client can send with its own Resend account: put its key in a Pages secret `RESEND_API_KEY_<NAME>` and write that name in the client's settings.

## WordPress connector

`connector/wordpress/koranga-leads/` (build the zip with `npm run plugin:zip` → `dist/koranga-leads.zip`).
Every deploy also publishes the current zip at `<panel>/dl/koranga-leads.zip`, so it can be installed from a link
(wp-admin → Plugins → Add New → Upload Plugin, or `/wp-admin/plugin-install.php?tab=upload`). The zip holds no keys.

* Read-only towards the site: listens to `elementor_pro/forms/new_record` after Elementor finished; it does not change forms,
  e-mails, CRM actions, theme or settings. Its script only adds a first-party cookie and a click listener.
* Never loses a lead: every event is stored in a local queue table first and delivered after the visitor already got the response;
  failures retry with back-off for 14 days (WP-Cron). The panel de-duplicates by event id.
* Settings → Koranga Leads: panel address, API key, WhatsApp tracking, status, "test connection", "send queue now",
  "send a test lead", "clear page cache". Administrators can also use REST: `koranga-leads/v1/status|settings|action`.
* On activation it clears the page cache (WP Fastest Cache, WP Rocket, LiteSpeed, W3TC, WP Super Cache, Autoptimize)
  so cached pages load the script.

## Other connectors: Israelevitz landings

The two Israelevitz landings (repo Oleg2v/israelevitz-landings, Astro + Pages Functions, same D1 database)
post every lead and WhatsApp click to `/api/v1/lead` and `/api/v1/click` themselves (`functions/_lib/hub.ts`
there), client `israelevitz`. Their campaign pages are bound to the landing domains
(`https://israelevitz-design.pages.dev/ | עיצוב פנים`, `https://israelevitz-architect.pages.dev/ | אדריכל מורשה היתר`).
The landings always send these permanent addresses for the row's `landing` field (`design` / `architect`), so the label
follows that field, not the host the visitor used.
The client has no alert recipients: the landing e-mails Limor itself and reports it in `site_notified`.

* `scripts/israelevitz-sync.sql` copies rows the landings could not deliver (`hub_status` `failed:%`) or that predate
  the copy; tests are never copied; safe to re-run.
* `scripts/israelevitz-status-sync.sql` carries status/note edits from the landings' old `/leads/` panels over to the hub;
  run it once when those panels are switched off.

## Adding a client

1. `/admin` → new client: id, name, site, alert recipients, sender, campaign pages, non-lead forms.
2. "API key" → put it with the panel address in the site plugin (Settings → Koranga Leads).
3. "Owner password" → give it to the client together with the panel address.

## Development

```sh
npm install
npm run check                        # TypeScript
cd panel && npx wrangler pages dev --d1 DB=<database_id> --persist-to ../.wrangler/state   # local panel
npm run db:migrate                   # schema on the remote D1 (idempotent)
HUB_SECRET=... node scripts/bootstrap-agency.mjs [--local | --sql-out file.sql]   # agency user + password
BASE=http://127.0.0.1:8788 AGENCY_PW=... node scripts/smoke.mjs                  # end-to-end check
npm run deploy                       # builds the plugin zip, then Cloudflare Pages (production branch main)
npm run plugin:lint && npm run plugin:zip
```

Pages secrets: `HUB_SECRET` (32+ random chars; changing it logs everyone out and invalidates all API keys),
`IP_SALT`, `RESEND_API_KEY` (send-only key for the sending domain). Vars: `MAIL_PROVIDER`, `MAIL_DAILY_CAP_TOTAL`, optional `PANEL_URL`.

Note: `wrangler pages dev` does not pick up the D1 binding from `wrangler.toml` here, so pass `--d1 DB=<id>` (deploys use the file).

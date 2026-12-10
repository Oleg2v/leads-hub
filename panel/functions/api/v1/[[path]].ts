// Connector API (server to server). Auth: "Authorization: Bearer <client API key>".
//   POST /api/v1/lead   — a form submission (idempotent by event_id)
//   POST /api/v1/click  — a WhatsApp click (idempotent by event_id)
//   GET  /api/v1/ping   — key check; answers the client's name
import { type Client, CLIENT_COLS, cleanFields, contactOf, hostOf, isNonLeadForm, matchPage, pagesOf } from "../../_lib/clients";
import {
  type Ctx,
  type Env,
  apiKeyTag,
  clean,
  cleanDevice,
  cleanTime,
  cleanUrl,
  clientKey,
  decodedPath,
  emailList,
  hitStmt,
  json,
  overLimit,
  pickAttribution,
  pruneHits,
  readBody,
} from "../../_lib/common";
import { type MailLead, mailBudget, recipients, sendLeadEmail, spendBudget } from "../../_lib/mail";

const WINDOW_MS = 10 * 60 * 1000;
const LEAD_LIMIT = 120; // per client per window
const CLICK_LIMIT = 600;
const BAD_KEY_LIMIT = 30; // per IP per window
const EVENT_RE = /^[A-Za-z0-9._:-]{8,80}$/;

async function authClient(env: Env, req: Request): Promise<Client | null> {
  const m = /^Bearer\s+(\S{10,200})$/i.exec(req.headers.get("authorization") || "");
  const key = m?.[1] || req.headers.get("x-api-key") || "";
  if (!key || key.length > 200) return null;
  const tag = await apiKeyTag(env, key);
  return env.DB.prepare(`SELECT ${CLIENT_COLS} FROM hub_clients WHERE api_key_tag = ?1 AND active = 1`).bind(tag).first<Client>();
}

type PageInfo = { url: string | null; path: string | null; title: string | null; key: string | null };

function pageInfo(client: Client, v: unknown): PageInfo {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const url = cleanUrl(o.url, 1000);
  const path = decodedPath(url) || clean(o.path, 300);
  return { url, path, title: clean(o.title, 300), key: matchPage(pagesOf(client), path, hostOf(url)) };
}

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export async function onRequest(ctx: Ctx): Promise<Response> {
  const { request, env } = ctx;
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/v1\/?/, "").replace(/\/+$/, "");
  if (!env.DB || !env.HUB_SECRET) return json({ error: "not_configured" }, 503);

  const ipKey = `badkey:${await clientKey(env, request)}`;
  if (await overLimit(env.DB, ipKey, BAD_KEY_LIMIT, WINDOW_MS)) return json({ error: "rate_limited" }, 429, { "retry-after": "600" });
  const client = await authClient(env, request);
  if (!client) {
    await hitStmt(env.DB, ipKey).run();
    return json({ error: "unauthorized" }, 401);
  }

  if (route === "ping") {
    return json({ ok: true, client: { id: client.id, name: client.name }, pages: pagesOf(client) });
  }

  if (route !== "lead" && route !== "click") return json({ error: "not_found" }, 404);
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });

  const parsed = await readBody(request, 96 * 1024, false);
  if (!parsed) return json({ error: "invalid_body" }, 400);
  const b = parsed.data;
  const eventId = typeof b.event_id === "string" && EVENT_RE.test(b.event_id) ? b.event_id : null;
  if (!eventId) return json({ error: "invalid_event_id" }, 400);

  const isLead = route === "lead";
  const rateKey = `${route}:${client.id}`;
  if (await overLimit(env.DB, rateKey, isLead ? LEAD_LIMIT : CLICK_LIMIT, WINDOW_MS)) {
    return json({ error: "rate_limited" }, 429, { "retry-after": "300" });
  }

  const page = pageInfo(client, b.page);
  const a = pickAttribution(obj(b.attribution), page.url);
  const device = cleanDevice(b.device);
  const isTest = b.test === true ? 1 : 0;
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  // the site connector queues events while the panel is unreachable: date them by when they happened
  const at = cleanTime(isLead ? b.submitted_at : b.clicked_at) || now;

  if (!isLead) {
    const kind = b.kind === "whatsapp" ? "whatsapp" : null;
    if (!kind) return json({ error: "invalid_kind" }, 400);
    const r = await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO hub_clicks (id, client_id, ext_id, created_at, clicked_at, kind, link, page_url, page_path, page_title, page_key,
           landing_page, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, device, is_test)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)`,
      ).bind(
        id,
        client.id,
        eventId,
        at,
        cleanTime(b.clicked_at),
        kind,
        cleanUrl(b.link, 500) || clean(b.link, 200),
        page.url,
        page.path,
        page.title,
        page.key,
        a.landing_page,
        a.referrer,
        a.utm_source,
        a.utm_medium,
        a.utm_campaign,
        a.utm_term,
        a.utm_content,
        a.gclid,
        device,
        isTest,
      ),
      hitStmt(env.DB, rateKey),
    ]);
    ctx.waitUntil(pruneHits(env.DB).catch(() => {}));
    return json({ ok: true, duplicate: !r[0].meta?.changes });
  }

  // ---- lead
  const fields = cleanFields(b.fields);
  if (!fields.some((f) => f.value)) return json({ error: "no_fields" }, 400);
  const contact = contactOf(fields);
  const form = obj(b.form);
  const formId = clean(form.id, 80);
  const formName = clean(form.name, 200);
  const kind = isNonLeadForm(client, formId, formName) ? "other" : "lead";
  const siteNotified = emailList(b.site_notified);

  const lead: MailLead = {
    id,
    created_at: at,
    name: contact.name,
    phone: contact.phone,
    email: contact.email,
    form_name: formName,
    fields,
    page_url: page.url,
    page_path: page.path,
    page_key: page.key,
    ...a,
    device,
    is_test: !!isTest,
  };

  const r = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO hub_leads (id, client_id, ext_id, created_at, submitted_at, source, form_id, form_name, name, phone, email, fields,
         page_url, page_path, page_title, page_key, landing_page, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid,
         device, is_test, site_notified, kind, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, 'new')`,
    ).bind(
      id,
      client.id,
      eventId,
      at,
      cleanTime(b.submitted_at),
      clean(b.source, 40) || "form",
      formId,
      formName,
      lead.name,
      lead.phone,
      lead.email,
      JSON.stringify(fields),
      page.url,
      page.path,
      page.title,
      page.key,
      a.landing_page,
      a.referrer,
      a.utm_source,
      a.utm_medium,
      a.utm_campaign,
      a.utm_term,
      a.utm_content,
      a.gclid,
      device,
      isTest,
      siteNotified.join(", ") || null,
      kind,
    ),
    hitStmt(env.DB, rateKey),
  ]);

  if (!r[0].meta?.changes) {
    const prev = await env.DB.prepare("SELECT id FROM hub_leads WHERE client_id = ?1 AND ext_id = ?2").bind(client.id, eventId).first<{ id: string }>();
    return json({ ok: true, duplicate: true, id: prev?.id ?? null });
  }

  // E-mail after the response; the outcome is written on the lead.
  const panelUrl = `${(env.PANEL_URL || url.origin).replace(/\/+$/, "")}/`;
  const { to, skipped } = recipients(client, siteNotified);
  ctx.waitUntil(
    (async () => {
      let status: string;
      const budget = kind === "lead" && to.length ? await mailBudget(env, client, to.length) : null;
      if (kind !== "lead") status = "skipped:not_lead";
      else if (!to.length) status = skipped.length ? "skipped:site_mail" : "skipped:no_recipients";
      else if (budget && !budget.ok) status = `skipped:${budget.reason}`;
      else {
        const res = await sendLeadEmail(env, client, lead, to, panelUrl);
        status = res.sent ? `sent:${res.to.join(",")}` : `failed:${res.reason}`;
        if (res.sent) await spendBudget(env, client, res.to.length);
        else console.warn("lead e-mail not sent:", client.id, res.reason);
      }
      if (skipped.length && status.startsWith("sent")) status += ` (site:${skipped.join(",")})`;
      await env.DB.prepare("UPDATE hub_leads SET mail_status = ?1 WHERE id = ?2").bind(status.slice(0, 300), id).run();
      await pruneHits(env.DB);
    })().catch((e) => console.warn("lead post-processing failed", e instanceof Error ? e.message : e)),
  );

  return json({ ok: true, id, kind });
}

// Panel: / (dashboard), /login, /logout, /app/{status,note,delete}, /export/{leads,clicks}.csv,
// /admin (agency: clients, keys, passwords). The connector API lives in api/v1.
import { COOKIE, SESSION_DAYS, cookieValue, issueSession, readSession, sessionCookie } from "./_lib/auth";
import {
  type Client,
  type User,
  CLIENT_ID_RE,
  getClient,
  listClients,
  pageLabel,
  pagesOf,
  parseFields,
  parsePagesText,
  userByPassword,
  visibleFields,
} from "./_lib/clients";
import {
  type Ctx,
  type D1Stmt,
  type Env,
  apiKeyTag,
  b64u,
  clean,
  cleanText,
  clientKey,
  emailList,
  formatPhone,
  hitStmt,
  isSameOrigin,
  json,
  localDateTime,
  localMidnightUtc,
  newApiKey,
  newPassword,
  NO_STORE,
  overLimit,
  passwordTag,
  pruneHits,
  readBody,
  tzParts,
} from "./_lib/common";
import {
  type ClickRow,
  type Dashboard,
  type Filters,
  type LeadRow,
  type ListPage,
  DEVICE_LABEL,
  OTHER_PAGES,
  REST_OF_SITE,
  renderAdmin,
  renderDashboard,
  renderLogin,
  renderMessage,
  renderSecret,
  STATUS_LABEL,
  STATUS_ORDER,
} from "./_lib/view";

const FAIL_LIMIT = 8; // failed logins per client per window
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const PAGE_SIZE = 100;
const EXPORT_MAX = 50_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const ATTR_COLS = "client_id, page_url, page_path, page_title, page_key, landing_page, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, device, is_test";
const LEAD_COLS = `id, created_at, kind, form_name, name, phone, email, fields, status, note, mail_status, site_notified, updated_at, ${ATTR_COLS}`;
const CLICK_COLS = `id, created_at, kind, link, ${ATTR_COLS}`;

// ---------------------------------------------------------------------------
// Responses

function htmlResponse(body: string, status = 200, nonce = "", extra: Record<string, string> = {}) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...NO_STORE,
      "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src ${nonce ? `'nonce-${nonce}'` : "'none'"}; connect-src 'self'; img-src 'self' data:; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
      "referrer-policy": "same-origin",
      ...extra,
    },
  });
}

const redirect = (to: string, extra: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location: to, ...NO_STORE, ...extra } });
const newNonce = () => b64u(crypto.getRandomValues(new Uint8Array(16)));
const viewer = (u: User) => ({ name: u.name, agency: !u.client_id });

// ---------------------------------------------------------------------------
// Filters and queries

function parseFilters(sp: URLSearchParams, user: User, clientIds: string[], pageKeys: (client: string) => string[]): Filters {
  const pick = (k: string, allowed: readonly string[]) => {
    const v = sp.get(k) || "";
    return allowed.includes(v) ? v : "";
  };
  const date = (k: string) => {
    const v = sp.get(k) || "";
    return DATE_RE.test(v) && !isNaN(Date.parse(v)) ? v : "";
  };
  const client = user.client_id ? "" : pick("client", clientIds);
  const scope = user.client_id || client;
  return {
    client,
    status: pick("status", STATUS_ORDER),
    from: date("from"),
    to: date("to"),
    page: scope ? pick("page", [...pageKeys(scope), OTHER_PAGES]) : "",
    show: pick("show", ["leads", "clicks"]),
    kind: pick("kind", ["other"]),
  };
}

function dayStartIso(v: string, addDays = 0) {
  const [, y, m, d] = v.match(DATE_RE)!;
  return localMidnightUtc(+y, +m, +d + addDays).toISOString();
}

type Where = { sql: string; args: unknown[] };
type WhereOpts = { dates?: boolean; page?: boolean; status?: boolean; kind?: boolean; tests?: boolean };

/** WHERE for leads/clicks. Every query is scoped to the viewer's client (or the agency's chosen client). */
function where(scope: string | null, f: Filters, o: WhereOpts = {}): Where {
  const c: string[] = [];
  const args: unknown[] = [];
  if (scope) {
    c.push("client_id = ?");
    args.push(scope);
  }
  if (o.dates !== false && f.from) {
    c.push("created_at >= ?");
    args.push(dayStartIso(f.from));
  }
  if (o.dates !== false && f.to) {
    c.push("created_at < ?");
    args.push(dayStartIso(f.to, 1));
  }
  if (o.page !== false && f.page) {
    if (f.page === OTHER_PAGES) c.push("page_key IS NULL");
    else {
      c.push("page_key = ?");
      args.push(f.page);
    }
  }
  if (o.kind) {
    c.push("kind = ?");
    args.push(f.kind === "other" ? "other" : "lead");
  }
  if (o.status && f.status) {
    c.push("status = ?");
    args.push(f.status);
  }
  if (!o.tests) c.push("is_test = 0");
  return { sql: c.length ? ` WHERE ${c.join(" AND ")}` : "", args };
}

/** Start of this week (Sunday) and this month, Israel time, as ISO strings. */
function periodStarts() {
  const p = tzParts(new Date());
  return { week: localMidnightUtc(p.y, p.m, p.d - p.wd).toISOString(), month: localMidnightUtc(p.y, p.m, 1).toISOString() };
}

const pageParam = (sp: URLSearchParams, k: string) => Math.max(1, Math.min(10_000, parseInt(sp.get(k) || "1", 10) || 1));

type Ctxt = { user: User; clients: Client[]; scope: string | null; filters: Filters };

async function context(env: Env, user: User, sp: URLSearchParams): Promise<Ctxt> {
  const clients = user.client_id ? [(await getClient(env.DB, user.client_id))!].filter(Boolean) : await listClients(env.DB);
  const byId = new Map(clients.map((c) => [c.id, c]));
  const filters = parseFilters(
    sp,
    user,
    clients.map((c) => c.id),
    (id) => pagesOf(byId.get(id)).map((p) => p.key),
  );
  return { user, clients, scope: user.client_id || filters.client || null, filters };
}

async function loadDashboard(env: Env, cx: Ctxt, sp: URLSearchParams): Promise<Dashboard> {
  const { scope, filters: f, clients } = cx;
  const db = env.DB;
  const leadRange = where(scope, f, { kind: true }); // scope + dates + page + kind=lead, no tests
  const leadPeriod = where(scope, f, { dates: false, kind: true });
  const clickRange = where(scope, f);
  const clickPeriod = where(scope, f, { dates: false });
  const leadList = where(scope, f, { status: true, kind: true, tests: true });
  const clickList = where(scope, f, { tests: true });
  const pageRangeL = where(scope, f, { page: false, kind: true });
  const pageRangeC = where(scope, f, { page: false });
  const { week, month } = periodStarts();
  const p = pageParam(sp, "p");
  const cp = pageParam(sp, "cp");

  const stmts: D1Stmt[] = [
    db
      .prepare(
        `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'new'), 0) AS s_new, COALESCE(SUM(status = 'talked'), 0) AS s_talked,
           COALESCE(SUM(status = 'closed'), 0) AS s_closed FROM hub_leads${leadRange.sql}`,
      )
      .bind(...leadRange.args),
    db
      .prepare(`SELECT COALESCE(SUM(created_at >= ?), 0) AS week, COALESCE(SUM(created_at >= ?), 0) AS month FROM hub_leads${leadPeriod.sql}`)
      .bind(week, month, ...leadPeriod.args),
    db.prepare(`SELECT COUNT(*) AS total FROM hub_clicks${clickRange.sql}`).bind(...clickRange.args),
    db
      .prepare(`SELECT COALESCE(SUM(created_at >= ?), 0) AS week, COALESCE(SUM(created_at >= ?), 0) AS month FROM hub_clicks${clickPeriod.sql}`)
      .bind(week, month, ...clickPeriod.args),
    db.prepare(`SELECT COALESCE(utm_campaign, '') AS c, COUNT(*) AS n FROM hub_leads${leadRange.sql} GROUP BY 1`).bind(...leadRange.args),
    db.prepare(`SELECT COALESCE(utm_campaign, '') AS c, COUNT(*) AS n FROM hub_clicks${clickRange.sql} GROUP BY 1`).bind(...clickRange.args),
    db.prepare(`SELECT client_id AS cl, page_key AS k, COUNT(*) AS n FROM hub_leads${pageRangeL.sql} GROUP BY 1, 2`).bind(...pageRangeL.args),
    db.prepare(`SELECT client_id AS cl, page_key AS k, COUNT(*) AS n FROM hub_clicks${pageRangeC.sql} GROUP BY 1, 2`).bind(...pageRangeC.args),
    db.prepare(`SELECT COUNT(*) AS n FROM hub_leads${leadList.sql}`).bind(...leadList.args),
    db.prepare(`SELECT ${LEAD_COLS} FROM hub_leads${leadList.sql} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(...leadList.args, PAGE_SIZE, (p - 1) * PAGE_SIZE),
    db.prepare(`SELECT COUNT(*) AS n FROM hub_clicks${clickList.sql}`).bind(...clickList.args),
    db.prepare(`SELECT ${CLICK_COLS} FROM hub_clicks${clickList.sql} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(...clickList.args, PAGE_SIZE, (cp - 1) * PAGE_SIZE),
  ];
  const overviewIdx = stmts.length;
  if (!scope && !cx.user.client_id) {
    stmts.push(
      db.prepare(
        `SELECT client_id AS id, COUNT(*) AS leads, COALESCE(SUM(status = 'new'), 0) AS fresh, COALESCE(SUM(created_at >= ?1), 0) AS week, MAX(created_at) AS last
         FROM hub_leads WHERE kind = 'lead' AND is_test = 0 GROUP BY client_id`,
      ).bind(week),
      db.prepare(`SELECT client_id AS id, COUNT(*) AS clicks FROM hub_clicks WHERE is_test = 0 GROUP BY client_id`),
    );
  }
  const res = await db.batch(stmts);
  const one = <T>(i: number) => (res[i].results[0] || {}) as T;
  const n = (v: unknown) => Number(v) || 0;

  const a = one<{ total: number; s_new: number; s_talked: number; s_closed: number }>(0);
  const b = one<{ week: number; month: number }>(1);
  const c = one<{ total: number }>(2);
  const d = one<{ week: number; month: number }>(3);

  const camp = new Map<string, { campaign: string; leads: number; clicks: number }>();
  const entry = (k: string) => camp.get(k) || camp.set(k, { campaign: k, leads: 0, clicks: 0 }).get(k)!;
  for (const r of res[4].results as { c: string; n: number }[]) entry(r.c).leads += n(r.n);
  for (const r of res[5].results as { c: string; n: number }[]) entry(r.c).clicks += n(r.n);
  const campaigns = [...camp.values()].sort((x, y) => y.leads - x.leads || y.clicks - x.clicks || x.campaign.localeCompare(y.campaign)).slice(0, 50);

  const pagesByClient: Record<string, ReturnType<typeof pagesOf>> = {};
  for (const cl of clients) pagesByClient[cl.id] = pagesOf(cl);
  const nameOf = (id: string) => clients.find((x) => x.id === id)?.name || id;
  const byPageMap = new Map<string, { key: string; label: string; leads: number; clicks: number; order: number }>();
  const pentry = (cl: string, k: string | null) => {
    const key = `${cl}|${k ?? ""}`;
    let e = byPageMap.get(key);
    if (!e) {
      const pages = pagesByClient[cl] || [];
      const idx = k ? pages.findIndex((x) => x.key === k) : -1;
      const label = k ? pageLabel(pages, k, k) : REST_OF_SITE;
      e = { key: k ?? OTHER_PAGES, label: scope ? label : `${nameOf(cl)} · ${label}`, leads: 0, clicks: 0, order: idx < 0 ? 999 : idx };
      byPageMap.set(key, e);
    }
    return e;
  };
  // the campaign pages of the shown client always appear, even with nothing yet
  if (scope) for (const pd of pagesByClient[scope] || []) pentry(scope, pd.key);
  for (const r of res[6].results as { cl: string; k: string | null; n: number }[]) pentry(r.cl, r.k).leads += n(r.n);
  for (const r of res[7].results as { cl: string; k: string | null; n: number }[]) pentry(r.cl, r.k).clicks += n(r.n);
  const byPage = [...byPageMap.values()].sort((x, y) => (scope ? x.order - y.order : y.leads - x.leads || y.clicks - x.clicks)).slice(0, 60);

  const leadTotal = n(one<{ n: number }>(8).n);
  const clickTotal = n(one<{ n: number }>(10).n);
  const pageOf = <T>(rows: T[], total: number, page: number): ListPage<T> => ({ rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });

  let overview: Dashboard["overview"] = null;
  if (res.length > overviewIdx) {
    const lm = new Map((res[overviewIdx].results as { id: string; leads: number; fresh: number; week: number; last: string }[]).map((r) => [r.id, r]));
    const cm = new Map((res[overviewIdx + 1].results as { id: string; clicks: number }[]).map((r) => [r.id, r]));
    overview = clients.map((cl) => ({
      id: cl.id,
      name: cl.name,
      active: cl.active,
      leads: n(lm.get(cl.id)?.leads),
      fresh: n(lm.get(cl.id)?.fresh),
      week: n(lm.get(cl.id)?.week),
      clicks: n(cm.get(cl.id)?.clicks),
      last: lm.get(cl.id)?.last || null,
    }));
  }

  const scopeClient = scope ? clients.find((x) => x.id === scope) : null;
  return {
    user: viewer(cx.user),
    scope: scopeClient ? { id: scopeClient.id, name: scopeClient.name } : null,
    clients: clients.map((x) => ({ id: x.id, name: x.name })),
    pagesByClient,
    filters: f,
    stats: {
      total: n(a.total),
      new: n(a.s_new),
      talked: n(a.s_talked),
      closed: n(a.s_closed),
      week: n(b.week),
      month: n(b.month),
      clicks: n(c.total),
      clicksWeek: n(d.week),
      clicksMonth: n(d.month),
    },
    campaigns,
    byPage: byPage.map(({ key, label, leads, clicks }) => ({ key, label, leads, clicks })),
    overview,
    leads: f.show === "clicks" ? null : pageOf(res[9].results as LeadRow[], leadTotal, p),
    clicks: f.show === "leads" ? null : pageOf(res[11].results as ClickRow[], clickTotal, cp),
  };
}

// ---------------------------------------------------------------------------
// CSV (UTF-8 with BOM, CRLF, Excel-friendly)

const BOM = String.fromCharCode(0xfeff);

function csvCell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // keep spreadsheet apps from running cell text as a formula
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvResponse(name: string, header: string[], rows: unknown[][]) {
  const body = BOM + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  const today = localDateTime(new Date().toISOString()).date;
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}-${today}.csv"`,
      ...NO_STORE,
      "x-content-type-options": "nosniff",
    },
  });
}

async function exportLeads(env: Env, cx: Ctxt) {
  const w = where(cx.scope, cx.filters, { status: true, kind: true, tests: true });
  const { results } = await env.DB.prepare(`SELECT ${LEAD_COLS} FROM hub_leads${w.sql} ORDER BY created_at DESC LIMIT ?`)
    .bind(...w.args, EXPORT_MAX)
    .all<LeadRow & { updated_at: string | null }>();
  const names = new Map(cx.clients.map((c) => [c.id, c]));
  const header = [
    "תאריך",
    "שעה",
    ...(cx.scope ? [] : ["לקוח"]),
    "שם",
    "טלפון",
    "אימייל",
    "סטטוס",
    "הערה",
    "עמוד",
    "טופס",
    "פרטי הטופס",
    "מקור (utm_source)",
    "מדיום (utm_medium)",
    "קמפיין (utm_campaign)",
    "מילת מפתח (utm_term)",
    "תוכן (utm_content)",
    "gclid",
    "עמוד כניסה",
    "כתובת העמוד",
    "הגיע מ (referrer)",
    "מכשיר",
    "בדיקה",
    "עודכן",
    "מזהה",
  ];
  const rows = results.map((r) => {
    const t = localDateTime(r.created_at);
    const u = r.updated_at ? localDateTime(r.updated_at) : null;
    const cl = names.get(r.client_id);
    return [
      t.date,
      t.time,
      ...(cx.scope ? [] : [cl?.name || r.client_id]),
      r.name,
      r.phone ? formatPhone(r.phone) : "",
      r.email,
      STATUS_LABEL[r.status] || r.status,
      r.note,
      pageLabel(pagesOf(cl), r.page_key, r.page_path),
      r.form_name,
      visibleFields(parseFields(r.fields))
        .map((f) => `${f.label.replace(/[:：]\s*$/, "")}: ${f.value}`)
        .join(" | "),
      r.utm_source,
      r.utm_medium,
      r.utm_campaign,
      r.utm_term,
      r.utm_content,
      r.gclid,
      r.landing_page,
      r.page_url,
      r.referrer,
      DEVICE_LABEL[r.device || ""] || r.device,
      r.is_test ? "כן" : "",
      u ? `${u.date} ${u.time}` : "",
      r.id,
    ];
  });
  return csvResponse("leads", header, rows);
}

async function exportClicks(env: Env, cx: Ctxt) {
  const w = where(cx.scope, cx.filters, { tests: true });
  const { results } = await env.DB.prepare(`SELECT ${CLICK_COLS} FROM hub_clicks${w.sql} ORDER BY created_at DESC LIMIT ?`)
    .bind(...w.args, EXPORT_MAX)
    .all<ClickRow>();
  const names = new Map(cx.clients.map((c) => [c.id, c]));
  const header = [
    "תאריך",
    "שעה",
    ...(cx.scope ? [] : ["לקוח"]),
    "עמוד",
    "מקור (utm_source)",
    "מדיום (utm_medium)",
    "קמפיין (utm_campaign)",
    "מילת מפתח (utm_term)",
    "תוכן (utm_content)",
    "gclid",
    "עמוד כניסה",
    "כתובת העמוד",
    "הגיע מ (referrer)",
    "קישור",
    "מכשיר",
    "בדיקה",
    "מזהה",
  ];
  const rows = results.map((r) => {
    const t = localDateTime(r.created_at);
    const cl = names.get(r.client_id);
    return [
      t.date,
      t.time,
      ...(cx.scope ? [] : [cl?.name || r.client_id]),
      pageLabel(pagesOf(cl), r.page_key, r.page_path),
      r.utm_source,
      r.utm_medium,
      r.utm_campaign,
      r.utm_term,
      r.utm_content,
      r.gclid,
      r.landing_page,
      r.page_url,
      r.referrer,
      r.link,
      DEVICE_LABEL[r.device || ""] || r.device,
      r.is_test ? "כן" : "",
      r.id,
    ];
  });
  return csvResponse("whatsapp-clicks", header, rows);
}

// ---------------------------------------------------------------------------
// Admin (agency)

async function adminData(env: Env, user: User, extra: { notice?: string; error?: string; open?: string } = {}) {
  const clients = await listClients(env.DB);
  const res = await env.DB.batch([
    env.DB.prepare("SELECT client_id AS id, COUNT(*) AS n, MAX(created_at) AS last FROM hub_leads WHERE is_test = 0 GROUP BY client_id"),
    env.DB.prepare("SELECT client_id AS id, COUNT(*) AS n FROM hub_users WHERE client_id IS NOT NULL GROUP BY client_id"),
  ]);
  const lm = new Map((res[0].results as { id: string; n: number; last: string }[]).map((r) => [r.id, r]));
  const om = new Map((res[1].results as { id: string; n: number }[]).map((r) => [r.id, Number(r.n) || 0]));
  return {
    user: viewer(user),
    clients: clients.map((c) => ({ ...c, leads: Number(lm.get(c.id)?.n) || 0, last: lm.get(c.id)?.last || null, owners: om.get(c.id) || 0 })),
    ...extra,
  };
}

async function adminPage(env: Env, user: User, extra: { notice?: string; error?: string; open?: string } = {}, status = 200) {
  const nonce = newNonce();
  return htmlResponse(renderAdmin(await adminData(env, user, extra), nonce), status, nonce);
}

async function saveClient(env: Env, user: User, b: Record<string, unknown>) {
  const id = typeof b.id === "string" ? b.id.trim() : "";
  if (!CLIENT_ID_RE.test(id)) return adminPage(env, user, { error: "מזהה לא תקין: אותיות קטנות באנגלית, ספרות ומקף." }, 400);
  const name = clean(b.name, 80);
  if (!name) return adminPage(env, user, { error: "חסר שם לקוח.", open: id }, 400);
  const site = clean(b.site_url, 200);
  const notify = emailList(b.notify_to).join(", ") || null;
  const from = clean(b.mail_from, 200);
  if (from && !/@[^@\s>]+\.[^@\s>]+/.test(from)) return adminPage(env, user, { error: "כתובת השולח לא תקינה.", open: id }, 400);
  const cap = Math.max(0, Math.min(1000, parseInt(String(b.mail_daily_cap ?? "20"), 10) || 0));
  const keyEnv = clean(b.mail_key_env, 60);
  if (keyEnv && !/^RESEND_API_KEY(_[A-Z0-9_]{1,40})?$/.test(keyEnv)) return adminPage(env, user, { error: "שם הסוד של מפתח Resend לא תקין.", open: id }, 400);
  const pages = parsePagesText(typeof b.pages === "string" ? b.pages : "");
  const forms = (typeof b.non_lead_forms === "string" ? b.non_lead_forms : "")
    .split(/\r?\n/)
    .map((x) => clean(x, 120))
    .filter((x): x is string => !!x)
    .slice(0, 30);
  const dedupe = b.dedupe_site_mail === "1" ? 1 : 0;
  const active = b.active === "1" ? 1 : 0;
  const now = new Date().toISOString();
  const exists = await getClient(env.DB, id);
  const isNew = b.is_new === "1";
  if (isNew && exists) return adminPage(env, user, { error: `המזהה ${id} כבר קיים. בחרו מזהה אחר.` }, 409);
  if (!isNew && !exists) return adminPage(env, user, { error: "הלקוח לא נמצא." }, 404);
  const vals = [name, site, notify, from, JSON.stringify(pages), dedupe, keyEnv, cap, forms.length ? JSON.stringify(forms) : null, active];
  if (exists) {
    await env.DB.prepare(
      `UPDATE hub_clients SET name = ?1, site_url = ?2, notify_to = ?3, mail_from = ?4, pages = ?5, dedupe_site_mail = ?6, mail_key_env = ?7,
         mail_daily_cap = ?8, non_lead_forms = ?9, active = ?10, updated_at = ?11 WHERE id = ?12`,
    )
      .bind(...vals, now, id)
      .run();
    return adminPage(env, user, { notice: `הלקוח ${name} נשמר.`, open: id });
  }
  await env.DB.prepare(
    `INSERT INTO hub_clients (name, site_url, notify_to, mail_from, pages, dedupe_site_mail, mail_key_env, mail_daily_cap, non_lead_forms, active, created_at, id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
  )
    .bind(...vals, now, id)
    .run();
  return adminPage(env, user, { notice: `הלקוח ${name} נוצר. עכשיו צרו לו מפתח API וסיסמה.`, open: id });
}

/** A new password with a tag no other user has (a clash is astronomically unlikely; retry anyway). */
async function uniquePassword(env: Env) {
  for (let i = 0; i < 5; i++) {
    const pw = newPassword();
    const tag = await passwordTag(env, pw);
    if (!(await userByPassword(env, tag))) return { pw, tag };
  }
  throw new Error("password_clash");
}

// ---------------------------------------------------------------------------
// Router

export async function onRequest(ctx: Ctx): Promise<Response> {
  const { request, env } = ctx;
  const url = new URL(request.url);
  if (url.pathname.startsWith("/assets/")) return ctx.next();
  if (!env.DB || !env.HUB_SECRET) {
    return htmlResponse(renderMessage("ניהול פניות", "המערכת עדיין לא הוגדרה (חסר מסד נתונים או מפתח)."), 503);
  }

  const path = url.pathname.replace(/^\/+/, "").replace(/\/+$/, "");
  const method = request.method.toUpperCase();

  if (path === "login") {
    if (method !== "POST") return redirect("/");
    if (!isSameOrigin(request)) return htmlResponse(renderLogin("הבקשה נחסמה. רעננו את הדף ונסו שוב."), 403);
    const key = `login:${await clientKey(env, request)}`;
    if (await overLimit(env.DB, key, FAIL_LIMIT, FAIL_WINDOW_MS)) {
      return htmlResponse(renderLogin("יותר מדי ניסיונות כושלים. נסו שוב בעוד רבע שעה."), 429);
    }
    const body = await readBody(request, 4096);
    const password = typeof body?.data.password === "string" ? body.data.password.trim().slice(0, 200) : "";
    let user = password.length >= 8 ? await userByPassword(env, await passwordTag(env, password)) : null;
    if (user?.client_id) {
      const c = await getClient(env.DB, user.client_id);
      if (!c?.active) user = null;
    }
    if (!user) {
      await hitStmt(env.DB, key).run();
      await pruneHits(env.DB);
      await new Promise((r) => setTimeout(r, 400));
      return htmlResponse(renderLogin("סיסמה שגויה"), 401);
    }
    return redirect("/", { "set-cookie": sessionCookie(await issueSession(env, user), SESSION_DAYS * 86400) });
  }

  if (path === "logout") return redirect("/", { "set-cookie": sessionCookie("", 0) });

  const user = await readSession(env, request);

  // ---- JSON actions from the dashboard
  if (path === "app/status" || path === "app/note" || path === "app/delete") {
    if (method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
    if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);
    if (!user) return json({ error: "unauthorized" }, 401);
    const body = await readBody(request, 8 * 1024);
    const id = typeof body?.data.id === "string" ? body.data.id : "";
    if (!UUID_RE.test(id)) return json({ error: "invalid" }, 400);
    const now = new Date().toISOString();
    // owners touch only their own client's leads
    const own = user.client_id ? " AND client_id = ?4" : "";
    const ownArgs = user.client_id ? [user.client_id] : [];

    if (path === "app/delete") {
      if (user.client_id) return json({ error: "forbidden" }, 403);
      const r = await env.DB.prepare("DELETE FROM hub_leads WHERE id = ?1").bind(id).run();
      if (!r.meta?.changes) return json({ error: "not_found" }, 404);
      return json({ ok: true, id });
    }
    if (path === "app/status") {
      const status = body!.data.status;
      if (typeof status !== "string" || !STATUS_LABEL[status]) return json({ error: "invalid" }, 400);
      const r = await env.DB.prepare(`UPDATE hub_leads SET status = ?1, updated_at = ?2 WHERE id = ?3${own}`).bind(status, now, id, ...ownArgs).run();
      if (!r.meta?.changes) return json({ error: "not_found" }, 404);
      return json({ ok: true, id, status });
    }
    const note = cleanText(body!.data.note, 1000);
    const r = await env.DB.prepare(`UPDATE hub_leads SET note = ?1, updated_at = ?2 WHERE id = ?3${own}`).bind(note, now, id, ...ownArgs).run();
    if (!r.meta?.changes) return json({ error: "not_found" }, 404);
    return json({ ok: true, id, note: note || "" });
  }

  if (path === "export/leads.csv" || path === "export/clicks.csv") {
    if (!user) return redirect("/");
    const cx = await context(env, user, url.searchParams);
    return path === "export/leads.csv" ? exportLeads(env, cx) : exportClicks(env, cx);
  }

  // ---- agency admin
  if (path === "admin" || path.startsWith("admin/")) {
    if (!user) return method === "GET" ? htmlResponse(renderLogin()) : redirect("/");
    if (user.client_id) return htmlResponse(renderMessage("אין הרשאה", "הדף זמין לסוכנות בלבד.", { href: "/", label: "ללוח הפניות" }), 403);
    if (path === "admin") return method === "GET" || method === "HEAD" ? adminPage(env, user) : redirect("/admin");
    if (method !== "POST") return redirect("/admin");
    if (!isSameOrigin(request)) return adminPage(env, user, { error: "הבקשה נחסמה. רעננו את הדף ונסו שוב." }, 403);
    const body = await readBody(request, 32 * 1024);
    const b = body?.data || {};

    if (path === "admin/save") return saveClient(env, user, b);

    if (path === "admin/agency-password") {
      const { pw, tag } = await uniquePassword(env);
      const now = new Date().toISOString();
      await env.DB.prepare("UPDATE hub_users SET pw_tag = ?1, updated_at = ?2 WHERE id = ?3").bind(tag, now, user.id).run();
      const fresh = { ...user, pw_tag: tag };
      const nonce = newNonce();
      return htmlResponse(
        renderSecret(viewer(user), { title: "סיסמת סוכנות חדשה", label: "סיסמה", secret: pw, lines: ["הסיסמה הקודמת כבר לא עובדת. חיבורים פתוחים במכשירים אחרים נותקו."], back: "/admin" }, nonce),
        200,
        nonce,
        { "set-cookie": sessionCookie(await issueSession(env, fresh), SESSION_DAYS * 86400) },
      );
    }

    const id = typeof b.id === "string" ? b.id : "";
    const client = CLIENT_ID_RE.test(id) ? await getClient(env.DB, id) : null;
    if (!client) return adminPage(env, user, { error: "הלקוח לא נמצא." }, 404);
    const now = new Date().toISOString();
    const origin = (typeof env.PANEL_URL === "string" && env.PANEL_URL) || url.origin;

    if (path === "admin/key") {
      const key = newApiKey();
      await env.DB.prepare("UPDATE hub_clients SET api_key_tag = ?1, key_created_at = ?2, updated_at = ?2 WHERE id = ?3").bind(await apiKeyTag(env, key), now, client.id).run();
      const nonce = newNonce();
      return htmlResponse(
        renderSecret(
          viewer(user),
          {
            title: `מפתח API · ${client.name}`,
            label: "מפתח API לתוסף האתר",
            secret: key,
            lines: [`בתוסף באתר (הגדרות ← Koranga Leads): כתובת המערכת ${origin.replace(/\/+$/, "")} והמפתח הזה.`, "המפתח הקודם (אם היה) כבר לא עובד."],
            back: `/admin#c-${client.id}`,
          },
          nonce,
        ),
        200,
        nonce,
      );
    }

    if (path === "admin/owner-password") {
      const { pw, tag } = await uniquePassword(env);
      const owner = await env.DB.prepare("SELECT id FROM hub_users WHERE client_id = ?1 ORDER BY created_at LIMIT 1").bind(client.id).first<{ id: string }>();
      if (owner) await env.DB.prepare("UPDATE hub_users SET pw_tag = ?1, name = ?2, updated_at = ?3 WHERE id = ?4").bind(tag, client.name, now, owner.id).run();
      else
        await env.DB.prepare("INSERT INTO hub_users (id, client_id, name, pw_tag, created_at) VALUES (?1, ?2, ?3, ?4, ?5)")
          .bind(crypto.randomUUID(), client.id, client.name, tag, now)
          .run();
      const nonce = newNonce();
      return htmlResponse(
        renderSecret(
          viewer(user),
          {
            title: `סיסמת לקוח · ${client.name}`,
            label: "סיסמה לכניסה ללוח הפניות",
            secret: pw,
            lines: [`כתובת הכניסה: ${origin.replace(/\/+$/, "")}/`, "הלקוח רואה רק את הפניות שלו. הסיסמה הקודמת (אם הייתה) כבר לא עובדת."],
            back: `/admin#c-${client.id}`,
          },
          nonce,
        ),
        200,
        nonce,
      );
    }
    return redirect("/admin");
  }

  // ---- dashboard
  if (path === "" && (method === "GET" || method === "HEAD")) {
    if (!user) return htmlResponse(renderLogin());
    const cx = await context(env, user, url.searchParams);
    if (user.client_id && !cx.clients.length) return htmlResponse(renderMessage("ניהול פניות", "החשבון לא פעיל."), 403);
    const nonce = newNonce();
    return htmlResponse(renderDashboard(await loadDashboard(env, cx, url.searchParams), nonce, PAGE_SIZE), 200, nonce);
  }

  if (!user && cookieValue(request, COOKIE) === "" && method === "GET") return redirect("/");
  return htmlResponse(renderMessage("לא נמצא", "הדף המבוקש לא נמצא.", { href: "/", label: "חזרה לפניות" }), 404);
}

// Server-rendered HTML for the panel. Hebrew, RTL, phone first, no external assets.
import { KORANGA_LOGO } from "./brand";
import { type Client, type PageDef, nonLeadForms, pageLabel, pagesText, parseFields, visibleFields } from "./clients";
import { escapeHtml as esc, fmtLocal, formatPhone, intlPhone } from "./common";
import { CSS } from "./styles";

export type Filters = { client: string; status: string; from: string; to: string; page: string; show: string; kind: string };

export const STATUS_LABEL: Record<string, string> = { new: "חדש", talked: "דיברנו", closed: "נסגרה עסקה" };
export const STATUS_ORDER = ["new", "talked", "closed"] as const;
export const DEVICE_LABEL: Record<string, string> = { mobile: "נייד", tablet: "טאבלט", desktop: "מחשב" };
export const NO_CAMPAIGN = "ללא קמפיין / אורגני";
export const OTHER_PAGES = "_other";
export const REST_OF_SITE = "שאר האתר";

type Attr = {
  client_id: string;
  page_url: string | null;
  page_path: string | null;
  page_title: string | null;
  page_key: string | null;
  landing_page: string | null;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;
  gclid: string | null;
  device: string | null;
  is_test: number;
};
export type LeadRow = Attr & {
  id: string;
  created_at: string;
  kind: string;
  form_name: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  fields: string;
  status: string;
  note: string | null;
  mail_status: string | null;
  site_notified: string | null;
};
export type ClickRow = Attr & { id: string; created_at: string; kind: string; link: string | null };
export type ListPage<T> = { rows: T[]; total: number; page: number; pages: number };
export type Stats = { total: number; new: number; talked: number; closed: number; week: number; month: number; clicks: number; clicksWeek: number; clicksMonth: number };
export type Overview = { id: string; name: string; active: number; leads: number; fresh: number; week: number; clicks: number; last: string | null };
export type Dashboard = {
  user: { name: string; agency: boolean };
  scope: { id: string; name: string } | null; // the client being shown (null = all clients, agency only)
  clients: { id: string; name: string }[];
  pagesByClient: Record<string, PageDef[]>;
  filters: Filters;
  stats: Stats;
  campaigns: { campaign: string; leads: number; clicks: number }[];
  byPage: { key: string; label: string; leads: number; clicks: number }[];
  overview: Overview[] | null;
  leads: ListPage<LeadRow> | null;
  clicks: ListPage<ClickRow> | null;
};

/** Query string for the current filters (+ extra params); empty values are left out. */
export function qs(f: Partial<Filters>, extra: Record<string, string | number | undefined> = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) {
    if (v === undefined || v === "" || ((k === "p" || k === "cp") && Number(v) <= 1)) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

const hasFilters = (f: Filters, agency: boolean) =>
  Object.entries(f).some(([k, v]) => v && !(agency && k === "client"));

// ---------------------------------------------------------------------------
// Shell and icons

const FAVICON = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='1 -1 16 16'%3E%3Crect x='5' y='0' width='11' height='4' fill='%23FB8500'/%3E%3Crect x='12' y='0' width='4' height='11' fill='%23FB8500'/%3E%3Crect x='8' y='5' width='3' height='3' fill='%23FCA84A'/%3E%3Crect x='5' y='8' width='3' height='3' fill='%23FDC27F'/%3E%3Crect x='2' y='11' width='3' height='3' fill='%23FEDBB3'/%3E%3C/svg%3E`;

function shell(title: string, body: string, nonce?: string, script?: string) {
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="same-origin"><meta name="theme-color" content="#0b0b0b"><meta name="color-scheme" content="dark"><link rel="icon" href="${FAVICON}"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}${
    script && nonce ? `<script nonce="${esc(nonce)}">${script}</script>` : ""
  }</body></html>`;
}

const ICON_WA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>`;
const ICON_TEL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M6.6 3.5h2.6l1.4 4-2 1.3a12 12 0 0 0 6.6 6.6l1.3-2 4 1.4v2.6a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z"/></svg>`;
const ICON_MAIL = `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></g></svg>`;
const ICON_OUT = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l-4 4 4 4M5 12h10"/></svg>`;
const ICON_DL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/></svg>`;
const ICON_GEAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></g></svg>`;
const ICON_LIST = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>`;

const FOOT_LINE = `<p class="login-foot">מערכת ניהול פניות · Koranga</p>`;

function header(user: { name: string; agency: boolean }, subtitle: string, nav: "dash" | "admin") {
  const initial = Array.from(user.name.trim())[0] || "?";
  const navLink = user.agency
    ? nav === "dash"
      ? `<a class="navl" href="/admin">${ICON_GEAR}<span>ניהול לקוחות</span></a>`
      : `<a class="navl" href="/">${ICON_LIST}<span>לוח פניות</span></a>`
    : "";
  return `<header class="bar"><div class="wrap bar-in"><div class="brand">${KORANGA_LOGO}<span class="sep" aria-hidden="true"></span><span class="brand-t"><b>ניהול פניות</b><small>${esc(subtitle)}</small></span></div><span class="who" title="מחובר/ת: ${esc(user.name)}"><span class="av" aria-hidden="true">${esc(initial)}</span><span class="who-t">מחובר/ת: <b dir="auto">${esc(user.name)}</b></span></span>${navLink}<a class="navl" href="/logout">${ICON_OUT}<span>יציאה</span></a></div></header>`;
}

const footer = `<footer class="wrap foot"><span>מערכת ניהול פניות</span><span class="sep" aria-hidden="true"></span>${KORANGA_LOGO}</footer>`;

// ---------------------------------------------------------------------------
// Simple pages

export function renderLogin(error = "") {
  return shell(
    "כניסה | ניהול פניות",
    `<main class="login"><form class="card login-card" method="post" action="/login">
${KORANGA_LOGO}
<h1>ניהול פניות</h1>
<p class="muted" style="margin:0">הזינו סיסמה כדי להיכנס</p>
${error ? `<p class="alert" role="alert" id="pw-err">${esc(error)}</p>` : ""}
<div class="field"><label for="pw">סיסמה</label><input id="pw" name="password" type="password" autocomplete="current-password" required autofocus dir="ltr"${error ? ` aria-invalid="true" aria-describedby="pw-err"` : ""}></div>
<button class="btn primary" type="submit">כניסה</button>
</form>${FOOT_LINE}</main>`,
  );
}

export function renderMessage(title: string, text: string, back?: { href: string; label: string }) {
  return shell(
    title,
    `<main class="login"><div class="card login-card">${KORANGA_LOGO}<h1>${esc(title)}</h1><p class="muted" style="margin:0">${esc(text)}</p>${
      back ? `<a class="btn primary" href="${esc(back.href)}">${esc(back.label)}</a>` : ""
    }</div>${FOOT_LINE}</main>`,
  );
}

// ---------------------------------------------------------------------------
// Cells

const dash = `<span class="muted">—</span>`;
/** Free text (campaign names, keywords): mostly Hebrew in Google Ads, so the direction follows the text. */
const auto = (v: string | null | undefined) => (v ? `<bdi dir="auto">${esc(v)}</bdi>` : dash);

function pathOf(lp: string | null) {
  if (!lp) return "";
  try {
    const p = new URL(lp, "https://x.invalid").pathname;
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  } catch {
    return lp;
  }
}

function sourceHtml(r: Attr) {
  if (r.utm_source || r.utm_medium) return `<span class="ltr">${esc([r.utm_source || "?", r.utm_medium].filter(Boolean).join(" / "))}</span>`;
  if (r.referrer) {
    let host = r.referrer;
    try {
      host = new URL(r.referrer).hostname;
    } catch {}
    return `<span class="muted">הפניה: </span><span class="ltr">${esc(host)}</span>`;
  }
  return `<span class="muted">ישיר</span>`;
}

const gclidMark = (g: string | null) => (g ? `<span class="sub">gclid <span class="yes" title="${esc(g)}">✓</span></span>` : "");

function pageHtml(d: Dashboard, r: Attr & { form_name?: string | null }) {
  const pages = d.pagesByClient[r.client_id] || [];
  const label = pageLabel(pages, r.page_key, r.page_path) || "—";
  const keyed = !!(r.page_key && pages.some((p) => p.key === r.page_key));
  const main = keyed ? `<bdi dir="auto">${esc(label)}</bdi>` : `<span class="ltr" title="${esc(r.page_url || "")}">${esc(label)}</span>`;
  const client = !d.scope ? `<span class="badge cl">${esc(d.clients.find((c) => c.id === r.client_id)?.name || r.client_id)}</span>` : "";
  return `${main}${client}${r.form_name ? `<span class="sub">${esc(r.form_name)}</span>` : ""}`;
}

function statusButton(r: LeadRow) {
  const s = STATUS_LABEL[r.status] ? r.status : "new";
  const next = STATUS_ORDER[(STATUS_ORDER.indexOf(s as (typeof STATUS_ORDER)[number]) + 1) % STATUS_ORDER.length];
  return `<button type="button" class="st st-${s}" data-id="${esc(r.id)}" data-status="${s}" aria-label="סטטוס: ${STATUS_LABEL[s]}. הקשה תשנה ל${STATUS_LABEL[next]}">${STATUS_LABEL[s]}</button>`;
}

function contactHtml(r: LeadRow) {
  const parts: string[] = [];
  if (r.phone) {
    const intl = intlPhone(r.phone);
    const shown = formatPhone(r.phone);
    parts.push(
      intl
        ? `<a class="wa" href="https://wa.me/${esc(intl)}" target="_blank" rel="noopener noreferrer" aria-label="וואטסאפ ל-${esc(shown)}">${ICON_WA}<span class="ltr">${esc(shown)}</span></a><a class="tel" href="tel:+${esc(intl)}" aria-label="חיוג ל-${esc(shown)}">${ICON_TEL}</a>`
        : `<span class="ltr">${esc(shown)}</span>`,
    );
  }
  if (r.email) parts.push(`<a class="mail" href="mailto:${esc(r.email)}" title="${esc(r.email)}">${ICON_MAIL}<span class="ltr">${esc(r.email)}</span></a>`);
  return parts.length ? `<div class="contact">${parts.join("")}</div>` : dash;
}

const MAIL_STATUS: [RegExp, string][] = [
  [/^sent/, "נשלח מייל התראה"],
  [/^skipped:site_mail/, "לא נשלח מייל: האתר כבר שולח לנמענים"],
  [/^skipped:not_lead/, "לא נשלח מייל: טופס שאינו פנייה"],
  [/^skipped:(client|hub)_daily_cap/, "לא נשלח מייל: הגעה למכסה היומית"],
  [/^skipped:no_recipients/, "אין נמענים להתראה"],
  [/^failed/, "שליחת המייל נכשלה"],
];
function mailText(s: string | null, agency: boolean, siteNotified: string | null = null) {
  // a site that sends its own lead e-mail and has no hub alert (e.g. a landing that mails the client itself)
  if (siteNotified && (!s || s.startsWith("skipped:no_recipients"))) return `המייל נשלח מהאתר: ${siteNotified}`;
  if (!s) return "";
  const label = MAIL_STATUS.find(([re]) => re.test(s))?.[1] || s;
  if (s.startsWith("sent:")) return `${label}: ${s.slice(5).replace(/,/g, ", ")}`;
  // the agency also sees why a send failed
  return agency && s.startsWith("failed:") ? `${label} (${s.slice(7)})` : label;
}

/** Percent-decoded URL for display (Hebrew slugs), falling back to the raw value. */
function readableUrl(u: string) {
  try {
    return decodeURI(u);
  } catch {
    return u;
  }
}

function detailsHtml(d: Dashboard, r: LeadRow) {
  const fields = visibleFields(parseFields(r.fields));
  // <bdi> keeps URLs and Latin text readable inside the RTL layout
  const kv = (k: string, v: string) => `<div><dt>${esc(k)}</dt><dd><bdi>${esc(v)}</bdi></dd></div>`;
  const attr: [string, string | null][] = [
    ["קמפיין", r.utm_campaign],
    ["מילת מפתח", r.utm_term],
    ["תוכן (utm_content)", r.utm_content],
    ["עמוד כניסה ראשון", r.landing_page ? pathOf(r.landing_page) + (r.landing_page.includes("?") ? ` ${r.landing_page.slice(r.landing_page.indexOf("?"))}` : "") : null],
    ["הגיע מ", r.referrer],
    ["כתובת העמוד", r.page_url ? readableUrl(r.page_url) : null],
    ["gclid", r.gclid],
  ];
  const mail = mailText(r.mail_status, d.user.agency, r.site_notified);
  return `<div class="xbox">
<p class="xh">פרטי הטופס</p>
${fields.length ? `<dl class="kv">${fields.map((f) => kv(f.label.replace(/[:：]\s*$/, ""), f.value)).join("")}</dl>` : `<p class="muted" style="margin:0">אין שדות</p>`}
<p class="xh">מקור</p>
<dl class="kv">${attr
    .filter(([, v]) => v)
    .map(([k, v]) => kv(k, v!))
    .join("") || kv("מקור", "ישיר")}</dl>
<div class="xfoot"><span>מזהה: <span class="ltr">${esc(r.id.slice(0, 8))}</span></span>${mail ? `<span class="mailst">${esc(mail)}</span>` : ""}${
    d.user.agency ? `<button type="button" class="btn sm danger" data-del="${esc(r.id)}">מחיקת הפנייה</button>` : ""
  }</div></div>`;
}

function leadBody(d: Dashboard, r: LeadRow) {
  const fieldsCount = visibleFields(parseFields(r.fields)).length;
  const name = r.name || r.email || (r.phone ? formatPhone(r.phone) : "") || "ללא שם";
  const badges = `${r.is_test ? `<span class="badge test">בדיקה</span>` : ""}${r.kind === "other" ? `<span class="badge">לא פנייה</span>` : ""}`;
  return `<tbody class="lead" data-status="${esc(r.status)}" data-lead="${esc(r.id)}">
<tr class="main">
<td class="c-date" data-label="תאריך"><span class="ltr">${esc(fmtLocal(r.created_at))}</span>${r.device ? `<span class="sub">${esc(DEVICE_LABEL[r.device] || r.device)}</span>` : ""}</td>
<td class="c-name bare" data-label="שם"><b dir="auto">${esc(name)}</b>${badges}<br><button type="button" class="more" aria-expanded="false" aria-controls="x-${esc(r.id)}">כל הפרטים (${fieldsCount})</button></td>
<td class="c-contact" data-label="יצירת קשר">${contactHtml(r)}</td>
<td class="c-page" data-label="עמוד">${pageHtml(d, r)}</td>
<td class="c-src" data-label="מקור">${sourceHtml(r)}${gclidMark(r.gclid)}</td>
<td class="c-camp" data-label="קמפיין / מילת מפתח">${auto(r.utm_campaign)}${r.utm_term ? `<span class="sub"><bdi dir="auto">${esc(r.utm_term)}</bdi></span>` : ""}</td>
<td class="c-status bare" data-label="סטטוס">${statusButton(r)}</td>
<td class="c-note" data-label="הערה"><textarea class="note" rows="1" maxlength="1000" data-id="${esc(r.id)}" data-saved="${esc(r.note || "")}" aria-label="הערה ל${esc(name)}" placeholder="הוסיפו הערה…">${esc(r.note || "")}</textarea></td>
</tr>
<tr class="x" id="x-${esc(r.id)}" hidden><td colspan="8">${detailsHtml(d, r)}</td></tr>
</tbody>`;
}

function clickRow(d: Dashboard, r: ClickRow) {
  return `<tr>
<td class="c-date" data-label="תאריך"><span class="ltr">${esc(fmtLocal(r.created_at))}</span>${r.device ? `<span class="sub">${esc(DEVICE_LABEL[r.device] || r.device)}</span>` : ""}${r.is_test ? `<span class="badge test">בדיקה</span>` : ""}</td>
<td class="c-page" data-label="עמוד">${pageHtml(d, r)}</td>
<td class="c-src nw" data-label="מקור">${sourceHtml(r)}</td>
<td class="c-camp" data-label="קמפיין">${auto(r.utm_campaign)}</td>
<td class="c-kw" data-label="מילת מפתח">${auto(r.utm_term)}</td>
<td class="c-gclid" data-label="gclid">${r.gclid ? `<span class="yes" title="${esc(r.gclid)}">✓</span>` : dash}</td>
<td class="c-lp" data-label="עמוד כניסה">${r.landing_page ? `<span class="ltr" title="${esc(r.landing_page)}">${esc(pathOf(r.landing_page))}</span>` : dash}</td>
</tr>`;
}

function pager(f: Filters, list: ListPage<unknown>, param: "p" | "cp", other: Record<string, number>, anchor: string) {
  if (list.pages <= 1) return "";
  const link = (n: number, label: string) => `<a class="btn" href="${esc(qs(f, { ...other, [param]: n }) || "?")}#${anchor}">${label}</a>`;
  return `<nav class="pager" aria-label="עמודים">${list.page > 1 ? link(list.page - 1, "הקודם") : ""}<span class="muted">עמוד ${list.page} מתוך ${list.pages}</span>${
    list.page < list.pages ? link(list.page + 1, "הבא") : ""
  }</nav>`;
}

function rangeText(list: ListPage<unknown>, size: number) {
  if (!list.total) return "0";
  const a = (list.page - 1) * size + 1;
  const b = Math.min(list.total, list.page * size);
  return list.total <= size ? String(list.total) : `${a}–${b} מתוך ${list.total}`;
}

const stat = (label: string, value: number, key: string, dot = "", cls = "") =>
  `<div class="stat${cls ? ` ${cls}` : ""}"><span class="k">${dot ? `<span class="dot dot-${dot}" aria-hidden="true"></span>` : ""}${esc(label)}</span><span class="v" data-stat="${key}">${value}</span></div>`;

const opt = (value: string, label: string, current: string) => `<option value="${esc(value)}"${value === current ? " selected" : ""}>${esc(label)}</option>`;

// ---------------------------------------------------------------------------
// Dashboard

export function renderDashboard(d: Dashboard, nonce: string, pageSize: number) {
  const f = d.filters;
  const s = d.stats;
  const ranged = f.from || f.to;
  const pages = { p: d.leads?.page ?? 1, cp: d.clicks?.page ?? 1 };
  const scopePages = d.scope ? d.pagesByClient[d.scope.id] || [] : [];

  const overviewHtml = d.overview
    ? `<section class="card" aria-labelledby="t-ov"><div class="card-head"><h2 id="t-ov">לקוחות</h2><span class="meta">${d.overview.length}</span><span class="actions"><a class="btn sm" href="/admin">${ICON_GEAR}ניהול לקוחות</a></span></div>
${
  d.overview.length
    ? `<div class="scroll"><table class="data mini"><thead><tr><th scope="col">לקוח</th><th scope="col" class="num">פניות</th><th scope="col" class="num">חדשות</th><th scope="col" class="num">השבוע</th><th scope="col" class="num">קליקים לוואטסאפ</th><th scope="col">פנייה אחרונה</th></tr></thead><tbody>${d.overview
        .map(
          (o) =>
            `<tr><td><a href="/${esc(qs({ client: o.id }))}">${esc(o.name)}</a>${o.active ? "" : `<span class="badge">מושבת</span>`}</td><td class="num">${o.leads}</td><td class="num">${o.fresh}</td><td class="num">${o.week}</td><td class="num">${o.clicks}</td><td class="nw"><span class="ltr">${o.last ? esc(fmtLocal(o.last)) : "—"}</span></td></tr>`,
        )
        .join("")}</tbody></table></div>`
    : `<p class="empty">עדיין אין לקוחות. <a href="/admin">הוספת לקוח</a></p>`
}</section>`
    : "";

  const statsHtml = `<section aria-labelledby="t-leads">
<h2 class="group-title" id="t-leads">פניות${ranged ? " (בטווח שנבחר)" : ""}</h2>
<div class="stats six">
${stat("סה״כ פניות", s.total, "total", "", "hot")}
${stat(STATUS_LABEL.new, s.new, "new", "new")}
${stat(STATUS_LABEL.talked, s.talked, "talked", "talked")}
${stat(STATUS_LABEL.closed, s.closed, "closed", "closed")}
${stat("השבוע", s.week, "week")}
${stat("החודש", s.month, "month")}
</div></section>
<section aria-labelledby="t-wa">
<h2 class="group-title" id="t-wa">קליקים לוואטסאפ${ranged ? " (בטווח שנבחר)" : ""}</h2>
<div class="stats">
${stat("סה״כ קליקים", s.clicks, "clicks", "wa", "hot-wa")}
${stat("השבוע", s.clicksWeek, "clicks-week")}
${stat("החודש", s.clicksMonth, "clicks-month")}
</div></section>`;

  const mini = (title: string, id: string, rows: { name: string; leads: number; clicks: number; muted?: boolean }[]) =>
    `<section class="card" aria-labelledby="${id}"><div class="card-head"><h2 id="${id}">${title}</h2><span class="meta">${ranged ? "בטווח התאריכים שנבחר" : "כל הזמן"}</span></div>
${
  rows.length
    ? `<div class="scroll"><table class="data mini"><thead><tr><th scope="col">${title === "לפי קמפיין" ? "קמפיין" : "עמוד"}</th><th scope="col" class="num">פניות</th><th scope="col" class="num">קליקים לוואטסאפ</th></tr></thead><tbody>${rows
        .map((r) => `<tr><td>${r.muted ? `<span class="muted">${esc(r.name)}</span>` : `<bdi dir="auto">${esc(r.name)}</bdi>`}</td><td class="num">${r.leads}</td><td class="num">${r.clicks}</td></tr>`)
        .join("")}</tbody></table></div>`
    : `<p class="empty">אין עדיין נתונים</p>`
}</section>`;

  const campHtml = `<div class="duo">${mini(
    "לפי עמוד",
    "t-pages",
    d.byPage.map((p) => ({ name: p.label, leads: p.leads, clicks: p.clicks, muted: p.key === OTHER_PAGES })),
  )}${mini(
    "לפי קמפיין",
    "t-camp",
    d.campaigns.map((c) => ({ name: c.campaign || NO_CAMPAIGN, leads: c.leads, clicks: c.clicks, muted: !c.campaign })),
  )}</div>`;

  const exportQs = qs(f);
  const clientField = d.user.agency
    ? `<div class="field"><label for="f-client">לקוח</label><select id="f-client" name="client">${opt("", "כל הלקוחות", f.client)}${d.clients.map((c) => opt(c.id, c.name, f.client)).join("")}</select></div>`
    : "";
  const pageField = d.scope
    ? `<div class="field"><label for="f-page">עמוד</label><select id="f-page" name="page">${opt("", "כל העמודים", f.page)}${scopePages.map((p) => opt(p.key, p.label, f.page)).join("")}${opt(OTHER_PAGES, REST_OF_SITE, f.page)}</select></div>`
    : "";
  const kindField = `<div class="field"><label for="f-kind">סוג</label><select id="f-kind" name="kind">${opt("", "פניות", f.kind)}${opt("other", "טפסים אחרים (לא פניות)", f.kind)}</select></div>`;
  const nFields = 4 + (clientField ? 1 : 0) + (pageField ? 1 : 0) + (kindField ? 1 : 0);
  const filtersHtml = `<form class="card filters" id="filters" method="get" action="/" aria-label="סינון" style="--fcols:${Math.min(nFields, 7)}">
${clientField}
<div class="field"><label for="f-status">סטטוס</label><select id="f-status" name="status">${opt("", "הכל", f.status)}${STATUS_ORDER.map((k) => opt(k, STATUS_LABEL[k], f.status)).join("")}</select></div>
<div class="field"><label for="f-from">מתאריך</label><input id="f-from" name="from" type="date" value="${esc(f.from)}"></div>
<div class="field"><label for="f-to">עד תאריך</label><input id="f-to" name="to" type="date" value="${esc(f.to)}"></div>
${pageField}
<div class="field"><label for="f-show">הצגה</label><select id="f-show" name="show">${opt("", "פניות וקליקים", f.show)}${opt("leads", "פניות בלבד", f.show)}${opt("clicks", "קליקים לוואטסאפ בלבד", f.show)}</select></div>
${kindField}
<div class="filter-actions"><button class="btn primary" type="submit">סינון</button>${hasFilters(f, d.user.agency) ? `<a class="btn" href="/${d.user.agency && f.client ? esc(qs({ client: f.client })) : ""}">ניקוי</a>` : ""}
<span class="exports"><a class="btn" href="/export/leads.csv${esc(exportQs)}">${ICON_DL}ייצוא פניות (CSV)</a><a class="btn" href="/export/clicks.csv${esc(exportQs)}">${ICON_DL}ייצוא קליקים (CSV)</a></span></div>
</form>`;

  const jump =
    d.leads && d.clicks
      ? `<nav class="jump" aria-label="מעבר מהיר"><a href="#leads">${f.kind === "other" ? "טפסים אחרים" : "פניות"} <b>${d.leads.total}</b></a><a href="#clicks">קליקים לוואטסאפ <b>${d.clicks.total}</b></a></nav>`
      : "";

  const leadsHtml = d.leads
    ? `<section class="card" id="leads" aria-labelledby="t-list">
<div class="card-head"><h2 id="t-list">${f.kind === "other" ? "טפסים אחרים" : "פניות"}</h2><span class="meta">${rangeText(d.leads, pageSize)}</span></div>
${
  d.leads.rows.length
    ? `<div class="scroll"><table class="data leads"><thead><tr><th scope="col">תאריך</th><th scope="col">שם</th><th scope="col">יצירת קשר</th><th scope="col">עמוד</th><th scope="col">מקור</th><th scope="col">קמפיין / מילת מפתח</th><th scope="col">סטטוס</th><th scope="col">הערה</th></tr></thead>${d.leads.rows
        .map((r) => leadBody(d, r))
        .join("")}</table></div>${pager(f, d.leads, "p", { cp: pages.cp }, "leads")}`
    : `<p class="empty">אין פניות להצגה</p>`
}
</section>`
    : "";

  const clicksHtml = d.clicks
    ? `<section class="card" id="clicks" aria-labelledby="t-clicks">
<div class="card-head"><h2 id="t-clicks">קליקים לוואטסאפ</h2><span class="meta">${rangeText(d.clicks, pageSize)}</span></div>
${
  d.clicks.rows.length
    ? `<div class="scroll"><table class="data clicks"><thead><tr><th scope="col">תאריך</th><th scope="col">עמוד</th><th scope="col">מקור</th><th scope="col">קמפיין</th><th scope="col">מילת מפתח</th><th scope="col">gclid</th><th scope="col">עמוד כניסה</th></tr></thead><tbody>${d.clicks.rows
        .map((r) => clickRow(d, r))
        .join("")}</tbody></table></div>${pager(f, d.clicks, "cp", { p: pages.p }, "clicks")}`
    : `<p class="empty">אין קליקים להצגה</p>`
}
</section>`
    : "";

  const subtitle = d.scope ? d.scope.name : "כל הלקוחות";
  const body = `${header(d.user, subtitle, "dash")}
<main class="wrap">
<div class="hello"><div><h1>לוח <em>פניות</em>${d.scope ? ` · <bdi>${esc(d.scope.name)}</bdi>` : ""}</h1><p>כל הפניות מהאתר, הקליקים לוואטסאפ והקמפיינים במקום אחד</p></div><span class="live"><i aria-hidden="true"></i>עודכן <span class="ltr">${esc(fmtLocal(new Date().toISOString()))}</span></span></div>
${overviewHtml}
${statsHtml}
${campHtml}
${filtersHtml}
${jump}
${leadsHtml}
${clicksHtml}
</main>
${footer}
<div class="toast" id="toast" role="status" aria-live="polite"></div>`;

  return shell(`ניהול פניות · ${subtitle}`, body, nonce, CLIENT_JS);
}

// ---------------------------------------------------------------------------
// Admin (agency only)

export type AdminData = {
  user: { name: string; agency: boolean };
  clients: (Client & { leads: number; last: string | null; owners: number })[];
  notice?: string;
  error?: string;
  open?: string;
};

function clientForm(c: Partial<Client> & { id?: string }, isNew: boolean) {
  const pages = c.pages ? (() => {
    try {
      return pagesText(JSON.parse(c.pages!));
    } catch {
      return "";
    }
  })() : "";
  const forms = nonLeadForms(c as Client).join("\n");
  const v = (x: unknown) => esc(x ?? "");
  const fid = isNew ? "new" : c.id;
  return `<form class="grid2" method="post" action="/admin/save">
${isNew ? `<input type="hidden" name="is_new" value="1"><div class="field"><label for="id-${fid}">מזהה (באנגלית)</label><input id="id-${fid}" name="id" required pattern="[a-z0-9][a-z0-9\\-]{1,30}" dir="ltr" placeholder="client-name"><span class="hint">אותיות קטנות, ספרות ומקף. לא ניתן לשנות אחר כך.</span></div>` : `<input type="hidden" name="id" value="${v(c.id)}">`}
<div class="field"><label for="name-${fid}">שם הלקוח</label><input id="name-${fid}" name="name" required maxlength="80" value="${v(c.name)}"></div>
<div class="field"><label for="site-${fid}">כתובת האתר</label><input id="site-${fid}" name="site_url" dir="ltr" maxlength="200" placeholder="https://" value="${v(c.site_url)}"></div>
<div class="field"><label for="to-${fid}">נמעני התראות (מייל)</label><input id="to-${fid}" name="notify_to" dir="ltr" maxlength="500" placeholder="a@client.com, b@client.com" value="${v(c.notify_to)}"><span class="hint">ריק = בלי מיילים, רק בלוח.</span></div>
<div class="field"><label for="from-${fid}">שולח המייל</label><input id="from-${fid}" name="mail_from" maxlength="200" placeholder="&quot;שם - פניות&quot; &lt;leads@domain&gt;" value="${v(c.mail_from)}"><span class="hint">דומיין שמאומת ב-Resend. ריק = ברירת המחדל של המערכת.</span></div>
<div class="field"><label for="cap-${fid}">מכסת מיילים ליום</label><input id="cap-${fid}" name="mail_daily_cap" type="number" min="0" max="1000" inputmode="numeric" value="${v(c.mail_daily_cap ?? 20)}"><span class="hint">כל נמען נספר. מעבר למכסה — הפנייה נשמרת בלוח בלבד.</span></div>
<div class="field"><label for="key-${fid}">מפתח Resend של הלקוח (שם הסוד)</label><input id="key-${fid}" name="mail_key_env" dir="ltr" maxlength="60" pattern="RESEND_API_KEY(_[A-Z0-9_]+)?" placeholder="RESEND_API_KEY" value="${v(c.mail_key_env)}"><span class="hint">ריק = המפתח הכללי. מפתח נפרד מוגדר כסוד בפרויקט.</span></div>
<div class="field full"><label for="pages-${fid}">עמודי קמפיין (שורה לכל עמוד: נתיב | שם)</label><textarea id="pages-${fid}" name="pages" dir="auto" placeholder="/lp/ | דף נחיתה">${v(pages)}</textarea><span class="hint">כתובת מלאה (https://lp.example.com/ | שם) = רק בדומיין הזה; עם "/" — כל הדומיין. מתאים לדפי נחיתה בדומיינים נפרדים.</span></div>
<div class="field full"><label for="forms-${fid}">טפסים שאינם פניות (שם או מזהה טופס, שורה לכל טופס)</label><textarea id="forms-${fid}" name="non_lead_forms" dir="auto" placeholder="טופס דרושים">${v(forms)}</textarea><span class="hint">נשמרים בלוח כ"טפסים אחרים", בלי מייל ובלי להיספר כפניות.</span></div>
<label class="check"><input type="checkbox" name="dedupe_site_mail" value="1"${c.dedupe_site_mail === 0 ? "" : " checked"}>לא לשלוח למי שכבר מקבל מייל מהטופס באתר</label>
<label class="check"><input type="checkbox" name="active" value="1"${c.active === 0 ? "" : " checked"}>לקוח פעיל</label>
<div class="row-actions full"><button class="btn primary" type="submit">${isNew ? "יצירת לקוח" : "שמירה"}</button></div>
</form>`;
}

export function renderAdmin(a: AdminData, nonce: string) {
  const list = a.clients
    .map(
      (c) => `<details class="cl"${a.open === c.id ? " open" : ""} id="c-${esc(c.id)}"><summary><bdi>${esc(c.name)}</bdi><span class="badge ltr">${esc(c.id)}</span>${c.active ? "" : `<span class="badge">מושבת</span>`}<span class="muted small">${c.leads} פניות · ${c.last ? `אחרונה ${esc(fmtLocal(c.last))}` : "אין פניות עדיין"}</span></summary>
<div class="in">
${clientForm(c, false)}
<div class="xbox"><p class="xh">גישה</p>
<p class="muted small" style="margin:0">מפתח API לתוסף: ${c.api_key_tag ? `קיים (נוצר ${esc(fmtLocal(c.key_created_at || c.created_at))})` : "עדיין לא נוצר"} · משתמשי לקוח: ${c.owners}</p>
<div class="row-actions">
<form method="post" action="/admin/key" data-confirm="${c.api_key_tag ? "המפתח הקיים יפסיק לעבוד מיד, והתוסף באתר יצטרך את המפתח החדש. להמשיך?" : ""}"><input type="hidden" name="id" value="${esc(c.id)}"><button class="btn sm" type="submit">${c.api_key_tag ? "מפתח API חדש" : "יצירת מפתח API"}</button></form>
<form method="post" action="/admin/owner-password" data-confirm="${c.owners ? "הסיסמה הקיימת של הלקוח תפסיק לעבוד. להמשיך?" : ""}"><input type="hidden" name="id" value="${esc(c.id)}"><button class="btn sm" type="submit">${c.owners ? "סיסמת לקוח חדשה" : "יצירת סיסמת לקוח"}</button></form>
<a class="btn sm" href="/${esc(qs({ client: c.id }))}">לוח הפניות של הלקוח</a>
</div></div>
</div></details>`,
    )
    .join("");

  const body = `${header(a.user, "ניהול לקוחות", "admin")}
<main class="wrap">
<div class="hello"><div><h1>ניהול <em>לקוחות</em></h1><p>לקוחות, נמעני התראות, עמודי קמפיין, מפתחות ותוסף האתר</p></div></div>
${a.notice ? `<p class="notice" role="status">${esc(a.notice)}</p>` : ""}${a.error ? `<p class="alert" role="alert">${esc(a.error)}</p>` : ""}
<section class="card" aria-labelledby="t-cl"><div class="card-head"><h2 id="t-cl">לקוחות</h2><span class="meta">${a.clients.length}</span></div>
<div style="display:grid;gap:10px">${list || `<p class="empty">עדיין אין לקוחות</p>`}</div></section>
<section class="card" aria-labelledby="t-new"><div class="card-head"><h2 id="t-new">לקוח חדש</h2></div>${clientForm({}, true)}</section>
<section class="card" aria-labelledby="t-ag"><div class="card-head"><h2 id="t-ag">סיסמת הסוכנות</h2></div>
<p class="muted" style="margin:0 0 12px">סיסמה חדשה לסוכנות (רואה את כל הלקוחות). הסיסמה הנוכחית תפסיק לעבוד, וכל החיבורים הפתוחים יתנתקו.</p>
<form method="post" action="/admin/agency-password" data-confirm="הסיסמה הנוכחית של הסוכנות תפסיק לעבוד. להמשיך?"><button class="btn" type="submit">סיסמת סוכנות חדשה</button></form></section>
</main>
${footer}`;
  return shell("ניהול לקוחות", body, nonce, ADMIN_JS);
}

/** One-time display of a new API key or password. */
export function renderSecret(user: { name: string; agency: boolean }, o: { title: string; label: string; secret: string; lines: string[]; back: string }, nonce: string) {
  const body = `${header(user, "ניהול לקוחות", "admin")}
<main class="wrap"><section class="card" style="max-width:720px;width:100%;margin:0 auto;display:grid;gap:14px">
<h1 style="font-size:22px">${esc(o.title)}</h1>
<p class="notice">מוצג פעם אחת בלבד. העתיקו ושמרו במקום בטוח — אי אפשר להציג אותו שוב, רק ליצור חדש.</p>
<div class="field"><span class="lbl">${esc(o.label)}</span><div class="secret"><code id="secret">${esc(o.secret)}</code><button class="btn" type="button" id="copy">העתקה</button></div></div>
${o.lines.map((l) => `<p class="muted" style="margin:0">${esc(l)}</p>`).join("")}
<div class="row-actions"><a class="btn primary" href="${esc(o.back)}">חזרה לניהול לקוחות</a></div>
</section></main>${footer}<div class="toast" id="toast" role="status" aria-live="polite"></div>`;
  return shell(o.title, body, nonce, SECRET_JS);
}

// ---------------------------------------------------------------------------
// Client scripts (inline, CSP nonce). Plain ES2017, no dependencies.

const TOAST_JS = `var toastEl = document.getElementById("toast"), toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2800);
  }`;

const SECRET_JS = `(function () {
  ${TOAST_JS}
  var b = document.getElementById("copy"), s = document.getElementById("secret");
  if (b && s) b.addEventListener("click", function () {
    var t = s.textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("הועתק"); }, function () {
      var r = document.createRange(); r.selectNodeContents(s); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); toast("סמנו והעתיקו");
    });
  });
})();`;

const ADMIN_JS = `(function () {
  document.addEventListener("submit", function (e) {
    var m = e.target.getAttribute && e.target.getAttribute("data-confirm");
    if (m && !confirm(m)) e.preventDefault();
  });
})();`;

const CLIENT_JS = `(function () {
  var ORDER = ["new", "talked", "closed"];
  var LABEL = { new: "חדש", talked: "דיברנו", closed: "נסגרה עסקה" };
  ${TOAST_JS}
  function post(url, data) {
    return fetch(url, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data)
    }).then(function (r) {
      if (r.status === 401) {
        toast("פג תוקף החיבור. מתחברים מחדש…");
        setTimeout(function () { location.reload(); }, 1400);
        throw new Error("auth");
      }
      if (!r.ok) throw new Error("http " + r.status);
      return r.json();
    });
  }
  function nextOf(s) { return ORDER[(ORDER.indexOf(s) + 1) % ORDER.length]; }
  function paint(btn, s) {
    btn.dataset.status = s;
    btn.className = "st st-" + s;
    btn.textContent = LABEL[s];
    btn.setAttribute("aria-label", "סטטוס: " + LABEL[s] + ". הקשה תשנה ל" + LABEL[nextOf(s)]);
    var box = btn.closest("tbody.lead");
    if (box) box.dataset.status = s;
  }
  function bump(s, d) {
    var el = document.querySelector('[data-stat="' + s + '"]');
    if (el) el.textContent = String(Math.max(0, (parseInt(el.textContent, 10) || 0) + d));
  }
  var counting = [];
  function finishCount() {
    for (var i = 0; i < counting.length; i++) counting[i].el.textContent = String(counting[i].to);
    counting = [];
  }
  (function countUp() {
    if (!window.requestAnimationFrame || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var els = document.querySelectorAll("[data-stat]");
    for (var i = 0; i < els.length; i++) {
      var to = parseInt(els[i].textContent, 10) || 0;
      if (to > 0) { counting.push({ el: els[i], to: to }); els[i].textContent = "0"; }
    }
    if (!counting.length) return;
    var t0 = 0, dur = 900;
    function frame(t) {
      if (!counting.length) return;
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      for (var i = 0; i < counting.length; i++) counting[i].el.textContent = String(Math.round(counting[i].to * e));
      if (p < 1) requestAnimationFrame(frame); else counting = [];
    }
    requestAnimationFrame(frame);
  })();
  var queue = {};
  document.addEventListener("click", function (e) {
    var more = e.target.closest && e.target.closest("button.more");
    if (more) {
      var x = document.getElementById(more.getAttribute("aria-controls"));
      var open = more.getAttribute("aria-expanded") !== "true";
      more.setAttribute("aria-expanded", open ? "true" : "false");
      if (x) x.hidden = !open;
      return;
    }
    var del = e.target.closest && e.target.closest("button[data-del]");
    if (del) {
      if (!confirm("למחוק את הפנייה לצמיתות?")) return;
      post("/app/delete", { id: del.dataset.del }).then(function () {
        var box = document.querySelector('tbody[data-lead="' + del.dataset.del + '"]');
        if (box) box.remove();
        toast("הפנייה נמחקה");
      }).catch(function (err) { if (err.message !== "auth") toast("המחיקה נכשלה"); });
      return;
    }
    var btn = e.target.closest && e.target.closest("button.st[data-id]");
    if (!btn) return;
    finishCount();
    var id = btn.dataset.id, prev = btn.dataset.status, next = nextOf(prev);
    paint(btn, next);
    bump(prev, -1);
    bump(next, 1);
    queue[id] = (queue[id] || Promise.resolve()).then(function () {
      return post("/app/status", { id: id, status: next }).catch(function (err) {
        if (btn.dataset.status === next) {
          paint(btn, prev);
          bump(next, -1);
          bump(prev, 1);
        }
        if (err.message !== "auth") toast("שמירת הסטטוס נכשלה. נסו שוב.");
      });
    });
  });

  function grow(t) {
    t.style.height = "auto";
    t.style.height = Math.min(t.scrollHeight + 2, 260) + "px";
  }
  var notes = document.querySelectorAll("textarea.note");
  for (var i = 0; i < notes.length; i++) if (notes[i].value) grow(notes[i]);
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (!t.matches || !t.matches("textarea.note")) return;
    grow(t);
    t.classList.remove("saved", "err");
  });
  function saveNote(t) {
    var v = t.value.trim();
    if (v === (t.dataset.saved || "") || t.dataset.busy) return;
    t.dataset.busy = "1";
    t.classList.add("saving");
    post("/app/note", { id: t.dataset.id, note: v }).then(function (res) {
      t.dataset.saved = res.note || "";
      t.classList.remove("saving", "err");
      t.classList.add("saved");
      setTimeout(function () { t.classList.remove("saved"); }, 2500);
    }).catch(function (err) {
      t.classList.remove("saving");
      t.classList.add("err");
      if (err.message !== "auth") toast("שמירת ההערה נכשלה. נסו שוב.");
    }).then(function () {
      delete t.dataset.busy;
      if (t !== document.activeElement && t.value.trim() !== (t.dataset.saved || "")) saveNote(t);
    });
  }
  document.addEventListener("focusout", function (e) {
    if (e.target.matches && e.target.matches("textarea.note")) saveNote(e.target);
  });
  addEventListener("pagehide", function () {
    var n = document.querySelectorAll("textarea.note");
    for (var i = 0; i < n.length; i++) saveNote(n[i]);
  });

  var form = document.getElementById("filters");
  if (form) {
    form.addEventListener("change", function (e) {
      if (e.target.tagName === "SELECT") {
        if (e.target.name === "client") { var pg = form.querySelector("[name=page]"); if (pg) pg.value = ""; }
        form.requestSubmit ? form.requestSubmit() : form.submit();
      }
    });
    form.addEventListener("submit", function () {
      for (var i = 0; i < form.elements.length; i++) {
        var el = form.elements[i];
        if ((el.tagName === "SELECT" || el.tagName === "INPUT") && !el.value) el.disabled = true;
      }
    });
    addEventListener("pageshow", function () {
      for (var i = 0; i < form.elements.length; i++) form.elements[i].disabled = false;
    });
  }
})();`;

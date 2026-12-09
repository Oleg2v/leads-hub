// New-lead e-mail. Off unless MAIL_PROVIDER is set; a failure here never fails the lead request.
import { type Client, type Field, pageLabel, pagesOf, visibleFields } from "./clients";
import { type Env, emailList, escapeHtml, fmtLocal, formatPhone, intlPhone } from "./common";

const KEY_ENV_RE = /^RESEND_API_KEY(_[A-Z0-9_]{1,40})?$/;
const DEFAULT_TOTAL_CAP = 60;

/** The Resend key for a client: its own secret when hub_clients.mail_key_env names one, else RESEND_API_KEY. */
export function resendKey(env: Env, client: Client): string | null {
  const name = client.mail_key_env && KEY_ENV_RE.test(client.mail_key_env) ? client.mail_key_env : "RESEND_API_KEY";
  const v = env[name];
  return typeof v === "string" && v ? v : null;
}

const utcMidnight = () => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime();
};

/**
 * Daily budget (Resend counts every recipient, per UTC day): the client's own cap and a cap for the whole hub,
 * so a burst on one client never uses up the e-mail quota other projects share.
 */
export async function mailBudget(env: Env, client: Client, n: number) {
  const since = utcMidnight();
  const res = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM hub_rate_hits WHERE key = ?1 AND ts >= ?2").bind(`mail:${client.id}`, since),
    env.DB.prepare("SELECT COUNT(*) AS n FROM hub_rate_hits WHERE key LIKE 'mail:%' AND ts >= ?1").bind(since),
  ]);
  const mine = Number((res[0].results[0] as { n?: number })?.n) || 0;
  const all = Number((res[1].results[0] as { n?: number })?.n) || 0;
  const cap = Math.max(0, Number(client.mail_daily_cap ?? 20));
  const total = Math.max(0, parseInt(env.MAIL_DAILY_CAP_TOTAL || "", 10) || DEFAULT_TOTAL_CAP);
  if (mine + n > cap) return { ok: false as const, reason: "client_daily_cap" };
  if (all + n > total) return { ok: false as const, reason: "hub_daily_cap" };
  return { ok: true as const };
}

/** Record sent recipients against the daily budget. */
export async function spendBudget(env: Env, client: Client, n: number) {
  const now = Date.now();
  const stmts = Array.from({ length: n }, () => env.DB.prepare("INSERT INTO hub_rate_hits (key, ts) VALUES (?1, ?2)").bind(`mail:${client.id}`, now));
  if (stmts.length) await env.DB.batch(stmts);
}

export type MailLead = {
  id: string;
  created_at: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  form_name: string | null;
  fields: Field[];
  page_url: string | null;
  page_path: string | null;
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
  is_test: boolean;
};

export type MailResult = { sent: true; id?: string; to: string[] } | { sent: false; reason: string };

const DEVICE: Record<string, string> = { mobile: "נייד", tablet: "טאבלט", desktop: "מחשב" };

/**
 * Recipients for a client's lead: its list, minus the addresses the site's own form e-mail already reached
 * (when the client keeps de-duplication on).
 */
export function recipients(client: Client, siteNotified: string[]) {
  const all = emailList(client.notify_to || "");
  if (!client.dedupe_site_mail) return { to: all, skipped: [] as string[] };
  const seen = new Set(siteNotified.map((s) => s.toLowerCase()));
  return { to: all.filter((e) => !seen.has(e)), skipped: all.filter((e) => seen.has(e)) };
}

function sourceText(l: MailLead) {
  if (l.utm_source || l.utm_medium) return [l.utm_source || "?", l.utm_medium].filter(Boolean).join(" / ");
  if (l.referrer) {
    try {
      return `הפניה: ${new URL(l.referrer).hostname}`;
    } catch {
      return l.referrer;
    }
  }
  return "ישיר";
}

export function leadEmail(client: Client, l: MailLead, panelUrl: string) {
  const pages = pagesOf(client);
  const page = pageLabel(pages, l.page_key, l.page_path) || "—";
  const who = l.name || l.email || (l.phone ? formatPhone(l.phone) : "") || "ללא שם";
  const subject = `${l.is_test ? "[בדיקה] " : ""}פנייה חדשה מהאתר — ${who} · ${page}`;

  const formRows: [string, string][] = visibleFields(l.fields).map((f) => [f.label.replace(/[:：]\s*$/, ""), f.value]);
  const metaRows: [string, string][] = [
    ["תאריך ושעה", fmtLocal(l.created_at)],
    ["עמוד", page],
    ...(l.form_name ? [["טופס", l.form_name] as [string, string]] : []),
    ["מקור", sourceText(l)],
    ["קמפיין", l.utm_campaign || "—"],
    ["מילת מפתח", l.utm_term || "—"],
    ["gclid", l.gclid ? "כן" : "לא"],
    ["מכשיר", (l.device && DEVICE[l.device]) || "—"],
  ];

  const intl = l.phone ? intlPhone(l.phone) : null;
  const text = [
    l.is_test ? "*** פניית בדיקה — אין צורך לטפל ***\n" : "",
    `פנייה חדשה מאתר ${client.name}.`,
    "",
    ...formRows.map(([k, v]) => `${k}: ${v}`),
    "",
    ...metaRows.map(([k, v]) => `${k}: ${v}`),
    ...(l.page_url ? [`כתובת העמוד: ${l.page_url}`] : []),
    "",
    ...(intl ? [`וואטסאפ: https://wa.me/${intl}`] : []),
    `לכל הפניות: ${panelUrl}`,
  ].join("\n");

  const cell = "padding:8px 12px;border-bottom:1px solid #eceef2;vertical-align:top;text-align:right";
  const th = `${cell};color:#5b6475;font-weight:500;white-space:nowrap;width:1%`;
  const rows = (r: [string, string][]) =>
    r.map(([k, v]) => `<tr><th style="${th}">${escapeHtml(k)}</th><td style="${cell};white-space:pre-wrap">${escapeHtml(v)}</td></tr>`).join("");
  const btn = (href: string, label: string, primary = false) =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;margin:4px 0 4px 8px;padding:10px 16px;border-radius:8px;text-decoration:none;${
      primary ? "background:#fb8500;color:#111;font-weight:600" : "border:1px solid #c9ced8;color:#1d2433"
    }">${escapeHtml(label)}</a>`;

  const html = `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;padding:24px 12px;background:#f4f5f7;font-family:Rubik,Heebo,Arial,sans-serif;color:#1d2433">
<div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #e3e6ec;border-radius:12px;overflow:hidden" dir="rtl">
<div style="padding:16px 20px;background:#0b0b0b;color:#fff;border-bottom:3px solid #fb8500"><div style="font-size:13px;color:#ffb35c">${escapeHtml(client.name)}</div><h1 style="margin:4px 0 0;font-size:20px;font-weight:600">${
    l.is_test ? "פניית בדיקה — " : ""
  }פנייה חדשה: ${escapeHtml(who)}</h1></div>
${l.is_test ? `<p style="margin:0;padding:10px 20px;background:#fff4e5;color:#8a4b00;font-size:14px">זוהי פניית בדיקה של המערכת. אין צורך לטפל בה.</p>` : ""}
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:15px">${rows(formRows)}</table>
<p style="margin:0;padding:14px 20px 6px">${intl ? btn(`https://wa.me/${intl}`, "וואטסאפ", true) + btn(`tel:+${intl}`, "חיוג") : ""}${l.email ? btn(`mailto:${l.email}`, "מייל") : ""}${btn(panelUrl, "לכל הפניות")}</p>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:13px;color:#5b6475;margin-top:8px">${rows(metaRows)}</table>
<p style="margin:0;padding:14px 20px;font-size:12px;color:#8a93a3">מערכת ניהול פניות · Koranga</p>
</div></body></html>`;
  return { subject, text, html };
}

export async function sendLeadEmail(env: Env, client: Client, lead: MailLead, to: string[], panelUrl: string): Promise<MailResult> {
  const provider = (env.MAIL_PROVIDER || "").trim().toLowerCase();
  if (!provider) return { sent: false, reason: "not_configured" };
  if (!to.length) return { sent: false, reason: "no_recipients" };
  const from = client.mail_from || env.MAIL_FROM_DEFAULT;
  if (!from) return { sent: false, reason: "no_sender" };
  const { subject, text, html } = leadEmail(client, lead, panelUrl);

  try {
    if (provider === "resend") {
      const key = resendKey(env, client);
      if (!key) return { sent: false, reason: "missing_api_key" };
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
          "idempotency-key": `lead-${lead.id}`,
        },
        body: JSON.stringify({ from, to, subject, text, html, ...(lead.email ? { reply_to: lead.email } : {}) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return { sent: false, reason: `http_${res.status}` };
      const data = (await res.json().catch(() => ({}))) as { id?: string };
      return { sent: true, id: data.id, to };
    }
    return { sent: false, reason: "unsupported_provider" };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.name : "error" };
  }
}

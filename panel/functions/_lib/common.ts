// Shared helpers for the hub Functions (intake API, panel, admin). No route lives in _lib.

export type D1Result<T = unknown> = { results: T[]; meta?: { changes?: number } };
export type D1Stmt = {
  bind(...v: unknown[]): D1Stmt;
  all<T = unknown>(): Promise<D1Result<T>>;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<D1Result>;
};
export type D1Database = { prepare(q: string): D1Stmt; batch(stmts: D1Stmt[]): Promise<D1Result[]> };

export interface Env {
  DB: D1Database;
  HUB_SECRET?: string; // HMAC key: sessions, password tags, API key tags (long random string)
  IP_SALT?: string; // HMAC key for hashing client IPs used by throttling (raw IPs are never stored)
  MAIL_PROVIDER?: string; // "resend" turns lead e-mails on; unset = off
  RESEND_API_KEY?: string;
  MAIL_FROM_DEFAULT?: string; // used when a client has no mail_from of its own
  PANEL_URL?: string; // public address of the panel, for links in e-mails (default: request origin)
  MAIL_DAILY_CAP_TOTAL?: string; // max lead e-mails (recipients) per UTC day for all clients together (default 60)
  [secret: string]: unknown; // per-client Resend keys: RESEND_API_KEY_<NAME> (hub_clients.mail_key_env)
}

export type Ctx = {
  request: Request;
  env: Env;
  params: { path?: string[] };
  waitUntil(p: Promise<unknown>): void;
  next(): Promise<Response>;
};

export const enc = new TextEncoder();
const dec = new TextDecoder();

export const NO_STORE = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };

export const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...NO_STORE, ...extra },
  });

export const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const b64uText = (s: string) => b64u(enc.encode(s));
export const textFromB64u = (s: string) => dec.decode(fromB64u(s));

export async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Random token from an unambiguous alphabet (no 0/O/1/l/I). */
export function randomToken(len: number, alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789") {
  const out: string[] = [];
  const max = 256 - (256 % alphabet.length);
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < max && out.length < len) out.push(alphabet[b % alphabet.length]);
    }
  }
  return out.join("");
}

// ---------------------------------------------------------------------------
// Secrets derived with HUB_SECRET (passwords and API keys are stored only as these tags)

export const passwordTag = (env: Env, password: string) => hmac(env.HUB_SECRET!, `pw:${password}`);
export const apiKeyTag = (env: Env, key: string) => hmac(env.HUB_SECRET!, `key:${key}`);
/** Connector API key: "klh_" + 40 random characters. */
export const newApiKey = () => `klh_${randomToken(40)}`;
/** Panel password: 4 groups of 4 (easy to dictate, ~95 bits). */
export const newPassword = () => [0, 1, 2, 3].map(() => randomToken(4)).join("-");

// ---------------------------------------------------------------------------
// Input cleaning

// Control characters become spaces; invisible direction/format marks are dropped.
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const INVISIBLE_RE = /[​‎‏‪-‮⁦-⁩﻿]/g;

/** Trimmed single-line string capped at `max` chars, or null when empty / not a string. */
export function clean(v: unknown, max: number): string | null {
  if (typeof v === "number" && isFinite(v)) v = String(v);
  if (typeof v !== "string") return null;
  const s = v.replace(INVISIBLE_RE, "").replace(CONTROL_RE, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return s || null;
}

/** Multi-line text (notes, textarea fields): keeps line breaks, drops other control characters. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v === "number" && isFinite(v)) v = String(v);
  if (typeof v !== "string") return null;
  const s = v
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE_RE, "")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
  return s || null;
}

/** Same-site path ("/a/?x=1"); anything else (full URLs, "//host", "javascript:") is dropped. */
export function cleanPath(v: unknown, max = 500): string | null {
  const s = clean(v, max);
  return s && s.startsWith("/") && !s.startsWith("//") ? s : null;
}

/** http(s) URL or null. */
export function cleanUrl(v: unknown, max = 1000): string | null {
  const s = clean(v, max);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? s : null;
  } catch {
    return null;
  }
}

/** Decoded path of a URL ("/מבצעי-סוף-שנה/"), no query. */
export function decodedPath(url: string | null): string | null {
  if (!url) return null;
  try {
    const p = new URL(url, "https://x.invalid").pathname;
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  } catch {
    return null;
  }
}

export const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

export function cleanEmail(v: unknown): string | null {
  const s = clean(v, 254);
  return s && EMAIL_RE.test(s) ? s.toLowerCase() : null;
}

/** Comma/space separated e-mail list → unique lower-case valid addresses. */
export function emailList(v: unknown): string[] {
  const parts = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\s]+/) : [];
  const out = new Set<string>();
  for (const p of parts) {
    const e = cleanEmail(p);
    if (e) out.add(e);
  }
  return [...out];
}

/**
 * Normalize an Israeli phone number to local format (0XXXXXXXXX) or return null.
 */
export function normalizeIlPhone(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 40) return null;
  let p = raw.replace(/[^\d+]/g, "");
  if (p.indexOf("+") > 0) return null;
  p = p.replace(/^(?:\+|00)?972(?:0)?/, "0");
  if (!/^\d+$/.test(p)) return null;
  if (/^05\d{8}$/.test(p)) return p; // mobile
  if (/^07\d{8}$/.test(p)) return p; // VoIP / 07x
  if (/^0[2-489]\d{7}$/.test(p)) return p; // landline
  return null;
}

/** "0541234567" -> "054-123-4567", "031234567" -> "03-123-4567"; other numbers as given. */
export function formatPhone(p: string) {
  if (/^0[57]\d{8}$/.test(p)) return `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
  if (/^0\d{8}$/.test(p)) return `${p.slice(0, 2)}-${p.slice(2, 5)}-${p.slice(5)}`;
  return p;
}

/** International digits for wa.me / tel: links, or null when the number is not usable. */
export function intlPhone(p: string): string | null {
  if (/^0\d{8,9}$/.test(p)) return `972${p.slice(1)}`;
  const d = p.replace(/[^\d]/g, "");
  if (p.trim().startsWith("+") && d.length >= 8 && d.length <= 15) return d;
  return null;
}

export const DEVICES = ["mobile", "tablet", "desktop"] as const;
export const cleanDevice = (v: unknown) => (typeof v === "string" && (DEVICES as readonly string[]).includes(v) ? v : null);

// ---------------------------------------------------------------------------
// Attribution

export const ATTR_FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid"] as const;
export const ATTR_MAX = 300;

export type Attribution = {
  landing_page: string | null;
  referrer: string | null;
} & Record<(typeof ATTR_FIELDS)[number], string | null>;

/** Attribution from an object; anything missing is filled from the page URL's own query string. */
export function pickAttribution(b: Record<string, unknown>, pageUrl: string | null): Attribution {
  const out = {
    // a site path ("/lp/?utm_source=x") or a full URL from the site connector
    landing_page: cleanPath(b.landing_page, ATTR_MAX) || cleanUrl(b.landing_page, ATTR_MAX),
    referrer: cleanUrl(b.referrer, ATTR_MAX),
  } as Attribution;
  for (const k of ATTR_FIELDS) out[k] = clean(b[k], ATTR_MAX);
  if (pageUrl) {
    try {
      const sp = new URL(pageUrl).searchParams;
      for (const k of ATTR_FIELDS) if (!out[k]) out[k] = clean(sp.get(k), ATTR_MAX);
    } catch {}
  }
  return out;
}

// ---------------------------------------------------------------------------
// Request checks and throttling

/** Origin (or Referer) host must equal the request host. Missing both = not same-origin. */
export function isSameOrigin(req: Request) {
  const host = new URL(req.url).host;
  const src = req.headers.get("origin") || req.headers.get("referer");
  if (!src || src === "null") return false;
  try {
    return new URL(src).host === host;
  } catch {
    return false;
  }
}

/** Non-reversible per-client key: HMAC of the connecting IP with a server secret. */
export async function clientKey(env: Env, req: Request) {
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  const salt = env.IP_SALT || env.HUB_SECRET || "hub-ip";
  return (await hmac(salt, `ip:${ip}`)).slice(0, 22);
}

export async function overLimit(db: D1Database, key: string, limit: number, windowMs: number) {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM hub_rate_hits WHERE key = ?1 AND ts > ?2")
    .bind(key, Date.now() - windowMs)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= limit;
}

/** Statement that records one hit (run it alone or inside a batch). */
export const hitStmt = (db: D1Database, key: string) => db.prepare("INSERT INTO hub_rate_hits (key, ts) VALUES (?1, ?2)").bind(key, Date.now());

/** Occasionally drop throttle rows older than a day. */
export async function pruneHits(db: D1Database, force = false) {
  if (!force && Math.random() > 0.05) return;
  await db.prepare("DELETE FROM hub_rate_hits WHERE ts < ?1").bind(Date.now() - 864e5).run();
}

/** Read a small request body as an object: JSON (any content type) or, when `forms` is on, form data. */
export async function readBody(
  req: Request,
  maxBytes = 16 * 1024,
  forms = true,
): Promise<{ data: Record<string, unknown>; form: boolean } | null> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > maxBytes) return null;
  const ct = req.headers.get("content-type") || "";
  try {
    if (forms && /application\/x-www-form-urlencoded|multipart\/form-data/i.test(ct)) {
      const fd = await req.formData();
      const data: Record<string, unknown> = {};
      fd.forEach((v, k) => {
        if (typeof v === "string") data[k] = v;
      });
      return { data, form: true };
    }
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const data = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? { data, form: false } : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Time (Asia/Jerusalem)

export const TZ = "Asia/Jerusalem";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const tzFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  weekday: "short",
});

export function tzParts(d: Date) {
  const o: Record<string, string> = {};
  for (const p of tzFmt.formatToParts(d)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, hh: +o.hour, mi: +o.minute, ss: +o.second, wd: WEEKDAYS.indexOf(o.weekday) };
}

/** UTC instant of local midnight (Israel time) of the given calendar day. Day overflow is allowed (d = 0, 32 ...). */
export function localMidnightUtc(y: number, m: number, d: number) {
  const guess = Date.UTC(y, m - 1, d);
  const offset = (t: number) => {
    const p = tzParts(new Date(t));
    return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mi, p.ss) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t); // settle across a DST change
  return new Date(t);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "03/12/26 14:05" (Israel time). */
export function fmtLocal(iso: string) {
  const d = new Date(iso);
  if (isNaN(+d)) return iso;
  const p = tzParts(d);
  return `${pad(p.d)}/${pad(p.m)}/${String(p.y).slice(2)} ${pad(p.hh)}:${pad(p.mi)}`;
}

/** { date: "2026-12-03", time: "14:05" } (Israel time) for exports. */
export function localDateTime(iso: string) {
  const d = new Date(iso);
  if (isNaN(+d)) return { date: iso, time: "" };
  const p = tzParts(d);
  return { date: `${p.y}-${pad(p.m)}-${pad(p.d)}`, time: `${pad(p.hh)}:${pad(p.mi)}` };
}

/** ISO time from the connector, or null if missing / implausible (over 30 days old or in the future). */
export function cleanTime(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 40) return null;
  const t = Date.parse(v);
  const now = Date.now();
  if (isNaN(t) || t < now - 30 * 864e5 || t > now + 10 * 60e3) return null;
  return new Date(t).toISOString();
}

export function escapeHtml(v: unknown) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

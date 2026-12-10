// Clients, users and the form-field helpers shared by intake, panel and e-mail.
import { type D1Database, type Env, clean, cleanEmail, cleanText, decodedPath, normalizeIlPhone } from "./common";

// host: optional site host ("lp.example.com"). Set when a client has several sites or landings that
// share paths (each landing at "/"); such a page matches only on that host or its subdomains.
export type PageDef = { key: string; path: string; label: string; host?: string };

export type Client = {
  id: string;
  name: string;
  site_url: string | null;
  api_key_tag: string | null;
  key_created_at: string | null;
  notify_to: string | null;
  mail_from: string | null;
  pages: string | null;
  dedupe_site_mail: number;
  mail_key_env: string | null;
  mail_daily_cap: number;
  non_lead_forms: string | null;
  active: number;
  created_at: string;
  updated_at: string | null;
};

export type User = { id: string; client_id: string | null; name: string; pw_tag: string };

export const CLIENT_ID_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;

export const CLIENT_COLS =
  "id, name, site_url, api_key_tag, key_created_at, notify_to, mail_from, pages, dedupe_site_mail, mail_key_env, mail_daily_cap, non_lead_forms, active, created_at, updated_at";

export async function getClient(db: D1Database, id: string) {
  return db.prepare(`SELECT ${CLIENT_COLS} FROM hub_clients WHERE id = ?1`).bind(id).first<Client>();
}

export async function listClients(db: D1Database) {
  const { results } = await db.prepare(`SELECT ${CLIENT_COLS} FROM hub_clients ORDER BY name COLLATE NOCASE`).all<Client>();
  return results;
}

/** Campaign pages of a client (bad JSON = none). */
export function pagesOf(c: Pick<Client, "pages"> | null | undefined): PageDef[] {
  if (!c?.pages) return [];
  try {
    const v = JSON.parse(c.pages);
    return Array.isArray(v)
      ? v.filter(
          (p) =>
            p &&
            typeof p.key === "string" &&
            typeof p.path === "string" &&
            typeof p.label === "string" &&
            (p.host === undefined || typeof p.host === "string"),
        )
      : [];
  } catch {
    return [];
  }
}

const normPath = (p: string) => {
  let s = p.trim();
  try {
    s = decodeURIComponent(s);
  } catch {}
  if (!s.startsWith("/")) s = `/${s}`;
  return s.replace(/\/+$/, "").toLowerCase() || "/";
};

/** "lp.example.com" or a subdomain of it (deployment previews such as "abc123.lp.example.com"). */
const hostMatches = (want: string, host: string | null) => !!host && (host === want || host.endsWith(`.${want}`));

/**
 * Key of the campaign page a path belongs to (exact page or below it), or null.
 * Pages with a host match only on that host (a host-bound "/" covers the whole host); the longest
 * path wins, a host-bound page before a path-only one of the same length.
 */
export function matchPage(pages: PageDef[], path: string | null, host: string | null = null): string | null {
  if (!path) return null;
  const p = normPath(path);
  const h = host ? host.toLowerCase() : null;
  let best: PageDef | null = null;
  let bestScore = -1;
  for (const d of pages) {
    if (d.host && !hostMatches(d.host, h)) continue;
    const dp = normPath(d.path);
    // "/" alone is the home page; "/" with a host is that whole site (a landing on its own domain)
    if (dp === "/" ? !!d.host || p === "/" : p === dp || p.startsWith(`${dp}/`)) {
      const score = dp.length * 2 + (d.host ? 1 : 0);
      if (score > bestScore) {
        best = d;
        bestScore = score;
      }
    }
  }
  return best?.key ?? null;
}

/** Host of a full URL, lower case, or null. */
export function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9֐-׿]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * Parse the admin textarea (one page per line) into page definitions with stable keys:
 *   "/lp/ | label"                        — that path on any of the client's sites
 *   "https://lp.example.com/ | label"     — that path on that host only (landings that share "/")
 */
export function parsePagesText(text: string): PageDef[] {
  const out: PageDef[] = [];
  const used = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const [rawPath, ...rest] = line.split("|");
    const path = clean(rawPath, 300);
    const label = clean(rest.join("|"), 80);
    if (!path || !label) continue;
    let p = path;
    let host: string | null = null;
    try {
      const u = new URL(path);
      if (u.protocol === "https:" || u.protocol === "http:") {
        p = u.pathname;
        host = u.hostname.toLowerCase() || null;
      }
    } catch {}
    const dp = decodedPath(p.startsWith("/") ? p : `/${p}`) || "/";
    // path-only keys stay as before (stored on existing leads); a host-bound key starts with the host
    let key = (host ? slug(`${host.replace(/\.pages\.dev$/, "")} ${dp}`) : slug(dp)) || "home";
    key = key.slice(0, 40);
    let k = key;
    for (let i = 2; used.has(k); i++) k = `${key}-${i}`;
    used.add(k);
    const def: PageDef = { key: k, path: dp.endsWith("/") || dp.includes(".") ? dp : `${dp}/`, label };
    if (host) def.host = host;
    out.push(def);
  }
  return out.slice(0, 30);
}

/** Forms kept as 'other' (not leads): names or ids, compared case-insensitively. */
export function nonLeadForms(c: Pick<Client, "non_lead_forms"> | null | undefined): string[] {
  if (!c?.non_lead_forms) return [];
  try {
    const v = JSON.parse(c.non_lead_forms);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x: string) => x.trim()) : [];
  } catch {
    return [];
  }
}

export function isNonLeadForm(c: Client, formId: string | null, formName: string | null) {
  const list = nonLeadForms(c).map((x) => x.toLowerCase());
  return list.some((x) => x === (formId || "").toLowerCase() || x === (formName || "").toLowerCase());
}

export const pagesText = (pages: PageDef[]) =>
  pages.map((p) => `${p.host ? `https://${p.host}${p.path}` : p.path} | ${p.label}`).join("\n");

export function pageLabel(pages: PageDef[], key: string | null, path: string | null) {
  if (key) {
    const d = pages.find((p) => p.key === key);
    if (d) return d.label;
  }
  return path === "/" ? "דף הבית" : path || "";
}

// ---------------------------------------------------------------------------
// Form fields

export type Field = { id: string; label: string; type: string; value: string };

const SKIP_TYPES = new Set(["password", "honeypot", "recaptcha", "recaptcha_v3", "html", "step", "submit"]);

/** Fields from the connector: [{id, label, type, value}] — capped, cleaned, secrets/honeypots dropped. */
export function cleanFields(v: unknown): Field[] {
  if (!Array.isArray(v)) return [];
  const out: Field[] = [];
  for (const f of v.slice(0, 80)) {
    if (!f || typeof f !== "object") continue;
    const o = f as Record<string, unknown>;
    const type = clean(o.type, 30)?.toLowerCase() || "text";
    if (SKIP_TYPES.has(type)) continue;
    const id = clean(o.id, 80) || "";
    const label = clean(o.label, 200) || id;
    let value: string | null;
    if (Array.isArray(o.value)) value = clean(o.value.map(String).join(", "), 4000);
    else value = type === "textarea" ? cleanText(o.value, 4000) : clean(o.value, 2000);
    if (!id && !label) continue;
    out.push({ id, label, type, value: value || "" });
  }
  return out;
}

const NAME_HINT = /(^|[\s_-])(name|full.?name|fullname)([\s_-]|$)|שם/i;
const NOT_NAME = /company|business|org|חברה|ארגון|עסק|משפחה|last|surname|מוצר|קורס|product|campaign|קמפיין|utm|landpage|page|origin|file/i;
const FIRST_HINT = /first|פרטי/i;
const LAST_HINT = /last|surname|משפחה/i;
const PHONE_HINT = /phone|tel|mobile|cell|טלפון|נייד|פלאפון/i;

/** Pick name, phone and e-mail out of a form's fields. */
export function contactOf(fields: Field[]) {
  let email: string | null = null;
  let phone: string | null = null;
  let name: string | null = null;
  let first: string | null = null;
  let last: string | null = null;
  for (const f of fields) {
    if (!f.value) continue;
    const key = `${f.id} ${f.label}`;
    if (!email && (f.type === "email" || /mail|דוא"?ל|מייל/i.test(key))) email = cleanEmail(f.value);
    if (!phone && (f.type === "tel" || PHONE_HINT.test(key)) && /\d{6,}/.test(f.value.replace(/[^\d]/g, ""))) {
      phone = normalizeIlPhone(f.value) || clean(f.value, 40);
    }
    if (f.type === "text" || f.type === "") {
      if (!first && FIRST_HINT.test(key) && NAME_HINT.test(key)) first = clean(f.value, 120);
      else if (!last && LAST_HINT.test(key) && /name|שם/i.test(key)) last = clean(f.value, 120);
      else if (!name && (f.id === "name" || (NAME_HINT.test(key) && !NOT_NAME.test(key)))) name = clean(f.value, 160);
    }
  }
  if (!name && (first || last)) name = [first, last].filter(Boolean).join(" ");
  return { name, phone, email };
}

/** Fields worth showing (hidden attribution fields already have their own columns). */
export const ATTR_FIELD_IDS = /^(utm_(source|medium|campaign|term|content)|gclid|gbraid|wbraid|fbclid|li_fat_id|msclkid|page_url|referrer|landpage|origin)$/i;

export function visibleFields(fields: Field[]) {
  return fields.filter((f) => f.value && !(f.type === "hidden" && ATTR_FIELD_IDS.test(f.id)));
}

export function parseFields(json: string | null): Field[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Users

export async function userByPassword(env: Env, tag: string) {
  return env.DB.prepare("SELECT id, client_id, name, pw_tag FROM hub_users WHERE pw_tag = ?1").bind(tag).first<User>();
}

export async function userById(env: Env, id: string) {
  return env.DB.prepare("SELECT id, client_id, name, pw_tag FROM hub_users WHERE id = ?1").bind(id).first<User>();
}

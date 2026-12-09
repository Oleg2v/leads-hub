// Clients, users and the form-field helpers shared by intake, panel and e-mail.
import { type D1Database, type Env, clean, cleanEmail, cleanText, decodedPath, normalizeIlPhone } from "./common";

export type PageDef = { key: string; path: string; label: string };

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
      ? v.filter((p) => p && typeof p.key === "string" && typeof p.path === "string" && typeof p.label === "string")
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

/** Key of the campaign page a path belongs to (exact page or below it), or null. */
export function matchPage(pages: PageDef[], path: string | null): string | null {
  if (!path) return null;
  const p = normPath(path);
  let best: PageDef | null = null;
  for (const d of pages) {
    const dp = normPath(d.path);
    if (dp === "/" ? p === "/" : p === dp || p.startsWith(`${dp}/`)) {
      if (!best || normPath(best.path).length < dp.length) best = d;
    }
  }
  return best?.key ?? null;
}

/** Parse the admin textarea "path | label" (one per line) into page definitions with stable keys. */
export function parsePagesText(text: string): PageDef[] {
  const out: PageDef[] = [];
  const used = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const [rawPath, ...rest] = line.split("|");
    const path = clean(rawPath, 300);
    const label = clean(rest.join("|"), 80);
    if (!path || !label) continue;
    let p = path;
    try {
      const u = new URL(path);
      p = u.pathname;
    } catch {}
    const dp = decodedPath(p.startsWith("/") ? p : `/${p}`) || "/";
    let key =
      dp
        .toLowerCase()
        .replace(/[^a-z0-9֐-׿]+/g, "-")
        .replace(/^-+|-+$/g, "") || "home";
    key = key.slice(0, 40);
    let k = key;
    for (let i = 2; used.has(k); i++) k = `${key}-${i}`;
    used.add(k);
    out.push({ key: k, path: dp.endsWith("/") || dp.includes(".") ? dp : `${dp}/`, label });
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

export const pagesText = (pages: PageDef[]) => pages.map((p) => `${p.path} | ${p.label}`).join("\n");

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

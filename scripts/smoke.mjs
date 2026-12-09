// End-to-end smoke test against a running panel (local `wrangler pages dev` or a deployment).
// Usage: BASE=http://127.0.0.1:8791 AGENCY_PW=xxxx-xxxx-xxxx-xxxx node scripts/smoke.mjs
// Creates a throwaway client "smoke-<ts>", exercises intake + panel, then deactivates it.
// Notification e-mails go to Resend's test inboxes (delivered+…@resend.dev): nothing reaches a real person.
const BASE = (process.env.BASE || "http://127.0.0.1:8791").replace(/\/+$/, "");
const AGENCY_PW = process.env.AGENCY_PW;
if (!AGENCY_PW) {
  console.error("AGENCY_PW is required");
  process.exit(2);
}

let failures = 0;
const ok = (cond, msg, extra) => {
  if (cond) console.log("  ok  " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg + (extra !== undefined ? " → " + JSON.stringify(extra).slice(0, 400) : ""));
  }
};

const origin = { origin: BASE };
async function login(pw) {
  const r = await fetch(BASE + "/login", {
    method: "POST",
    redirect: "manual",
    headers: { ...origin, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: pw }),
  });
  const c = r.headers.get("set-cookie") || "";
  const m = c.match(/klh_s=([^;]+)/);
  return { status: r.status, cookie: m ? `klh_s=${m[1]}` : "" };
}
const page = (cookie, path) => fetch(BASE + path, { headers: { cookie }, redirect: "manual" });
const form = (cookie, path, data) =>
  fetch(BASE + path, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, ...origin, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(data),
  });
const post = (cookie, path, data) =>
  fetch(BASE + path, { method: "POST", headers: { cookie, ...origin, "content-type": "application/json" }, body: JSON.stringify(data) });
const api = (key, route, body) =>
  fetch(`${BASE}/api/v1/${route}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const id = `smoke-${Date.now().toString(36)}`;
const ev = (s) => `${id}-${s}-${Math.random().toString(36).slice(2, 10)}`;

console.log(`panel ${BASE}, client ${id}`);

console.log("login");
ok((await login("wrong-password-123")).status === 401, "bad password → 401");
const ag = await login(AGENCY_PW);
ok([302, 303].includes(ag.status) && ag.cookie, "agency login", ag.status);
const A = ag.cookie;

console.log("admin");
let r = await form(A, "/admin/save", {
  is_new: "1",
  id,
  name: "Smoke Test",
  site_url: "https://example.com",
  notify_to: "delivered+a@resend.dev, delivered+b@resend.dev",
  mail_from: process.env.MAIL_FROM || '"Smoke - פניות" <leads@example.com>',
  mail_daily_cap: "5",
  mail_key_env: "",
  pages: "/lp_v2/ | דף נחיתה\n/מבצעי-סוף-שנה/ | מבצעי סוף שנה",
  non_lead_forms: "טופס דרושים",
  dedupe_site_mail: "1",
  active: "1",
});
ok([200, 302, 303].includes(r.status), "create client", r.status);
r = await form(A, "/admin/save", { is_new: "1", id, name: "dup" });
ok(r.status === 409, "duplicate id → 409", r.status);
r = await form(A, "/admin/key", { id });
const keyHtml = await r.text();
const KEY = (keyHtml.match(/<code id="secret">([^<]+)</) || [])[1];
ok(r.status === 200 && KEY, "api key issued");
r = await form(A, "/admin/owner-password", { id });
const pwHtml = await r.text();
const OWNER_PW = (pwHtml.match(/<code id="secret">([^<]+)</) || [])[1];
ok(r.status === 200 && OWNER_PW, "owner password issued");

console.log("api");
ok((await api("klh_bad_key_000000000000000000000000000000000", "ping")).status === 401, "bad key → 401");
r = await api(KEY, "ping");
const ping = await r.json();
ok(r.status === 200 && ping.client?.id === id && ping.pages?.length === 2, "ping", ping);

const attribution = { utm_source: "google", utm_medium: "cpc", utm_campaign: "smoke_campaign", gclid: "TeSt123", landing_page: "https://example.com/lp_v2/?utm_source=google", referrer: "https://www.google.com/" };
const leadBody = (eid, extra = {}) => ({
  event_id: eid,
  submitted_at: new Date().toISOString(),
  source: "elementor",
  form: { id: "f1a2b3", name: "טופס ליד" },
  fields: [
    { id: "name", label: "שם מלא", type: "text", value: "בדיקה מערכת" },
    { id: "phone", label: "טלפון", type: "tel", value: "050-123-4567" },
    { id: "email", label: "אימייל", type: "email", value: "test@example.com" },
    { id: "message", label: "הודעה", type: "textarea", value: "שורה 1\nשורה 2 <b>x</b>" },
    { id: "utm_source", label: "utm_source", type: "hidden", value: "google" },
  ],
  page: { url: "https://example.com/lp_v2/?utm_source=google&utm_campaign=smoke_campaign", title: "LP v2" },
  attribution,
  device: "mobile",
  test: true,
  ...extra,
});
const e1 = ev("lead");
r = await api(KEY, "lead", leadBody(e1));
const l1 = await r.json();
ok(r.status === 200 && l1.ok && l1.id && l1.kind === "lead", "lead accepted", l1);
r = await api(KEY, "lead", leadBody(e1));
const l1b = await r.json();
ok(l1b.duplicate === true && l1b.id === l1.id, "same event_id → duplicate, same id", l1b);

// footer form whose site e-mail already reached both recipients
r = await api(KEY, "lead", {
  ...leadBody(ev("footer")),
  form: { id: "foot01", name: "טופס פוטר" },
  page: { url: "https://example.com/%D7%9E%D7%91%D7%A6%D7%A2%D7%99-%D7%A1%D7%95%D7%A3-%D7%A9%D7%A0%D7%94/", title: "מבצעים" },
  site_notified: ["Delivered+A@resend.dev", "delivered+b@resend.dev"],
});
const l2 = await r.json();
ok(r.status === 200 && l2.ok, "footer lead accepted", l2);

r = await api(KEY, "lead", { ...leadBody(ev("job")), form: { id: "jobs", name: "טופס דרושים" } });
const l3 = await r.json();
ok(r.status === 200 && l3.kind === "other", "job form → kind other", l3);

r = await api(KEY, "lead", { ...leadBody(ev("empty")), fields: [{ id: "x", type: "recaptcha", label: "recaptcha", value: "tok" }, { id: "y", type: "text", label: "שם", value: "" }] });
ok(r.status === 400, "no fields → 400", r.status);
r = await api(KEY, "lead", { ...leadBody("bad id!") });
ok(r.status === 400, "bad event_id → 400", r.status);

r = await api(KEY, "click", { event_id: ev("click"), kind: "whatsapp", link: "https://wa.me/972501234567?text=hi", page: { url: "https://example.com/lp_v2/", title: "LP v2" }, attribution, device: "desktop", test: true });
const c1 = await r.json();
ok(r.status === 200 && c1.ok && c1.duplicate === false, "click accepted", c1);
r = await api(KEY, "click", { event_id: ev("click"), kind: "phone", link: "tel:1" });
ok(r.status === 400, "non-whatsapp click → 400", r.status);

await sleep(1500); // waitUntil mail outcome

console.log("owner panel");
const ow = await login(OWNER_PW);
ok([302, 303].includes(ow.status) && ow.cookie, "owner login", ow.status);
const O = ow.cookie;
r = await page(O, "/");
let html = await r.text();
ok(r.status === 200 && html.includes("בדיקה מערכת"), "owner sees leads");
ok(html.includes("dir=\"rtl\"") || html.includes("dir='rtl'"), "RTL page");
if (process.env.FORBIDDEN) ok(!new RegExp(process.env.FORBIDDEN, "i").test(html), `white label: no /${process.env.FORBIDDEN}/ in the panel`);
r = await page(O, "/admin");
ok(r.status === 403, "owner → /admin forbidden", r.status);
r = await post(O, "/app/status", { id: l1.id, status: "talked" });
ok(r.status === 200, "owner sets status", await r.text());
r = await post(O, "/app/note", { id: l1.id, note: "חזרנו אליו" });
ok(r.status === 200, "owner writes note");
r = await post(O, "/app/delete", { id: l1.id });
ok(r.status === 403, "owner cannot delete", r.status);
r = await fetch(BASE + "/app/status", { method: "POST", headers: { cookie: O, origin: "https://evil.example", "content-type": "application/json" }, body: JSON.stringify({ id: l1.id, status: "closed" }) });
ok(r.status === 403, "cross-origin action blocked", r.status);
r = await page(O, "/export/leads.csv?show=all");
const csvBytes = new Uint8Array(await r.arrayBuffer());
const csv = new TextDecoder().decode(csvBytes);
ok(r.status === 200 && csvBytes[0] === 0xef && csvBytes[1] === 0xbb && csv.includes("בדיקה מערכת") && csv.includes("smoke_campaign"), "leads CSV (BOM, data)", csv.slice(0, 200));
r = await page(O, "/export/clicks.csv");
ok(r.status === 200, "clicks CSV", r.status);

console.log("agency panel");
r = await page(A, `/?client=${id}&show=all`);
html = await r.text();
ok(r.status === 200 && html.includes("חזרנו אליו"), "agency sees owner's note");
ok(html.includes("טופס פוטר") || html.includes("foot01"), "footer lead listed");
r = await page(A, `/?client=${id}&kind=other&show=all`);
html = await r.text();
ok(html.includes("טופס דרושים"), "kind=other filter shows job form");
r = await page(A, `/?client=${id}&page=lp_v2&show=all`);
ok(r.status === 200, "page filter", r.status);

console.log("mail outcomes (no Resend key locally → failed/skip expected)");
r = await page(A, `/?client=${id}&show=all`);
html = await r.text();
const mails = [...html.matchAll(/class="mailst">([^<]*)</g)].map((m) => m[1]);
for (const m of mails) console.log("  mail: " + m);
if (process.env.EXPECT_MAIL) ok(mails.some((m) => m.startsWith("נשלח מייל התראה")), "notification e-mail sent (EXPECT_MAIL)");

console.log("cleanup");
r = await post(A, "/app/delete", { id: l1.id });
ok(r.status === 200, "agency deletes test lead", r.status);
r = await form(A, "/admin/save", { id, name: "Smoke Test", site_url: "https://example.com", notify_to: "", mail_from: "", mail_daily_cap: "0", pages: "", non_lead_forms: "", active: "" });
ok([200, 302, 303].includes(r.status), "deactivate client", r.status);
ok((await login(OWNER_PW)).status === 401, "inactive client's owner can't log in");
ok((await api(KEY, "ping")).status === 401, "inactive client's key rejected");

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);

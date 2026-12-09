#!/usr/bin/env node
// Creates (or resets) the agency user of the panel and prints its new password once.
// Everything else (clients, API keys, client passwords) is done in the panel: /admin.
//
//   HUB_SECRET=<the Pages secret> node scripts/bootstrap-agency.mjs [--name Koranga] [--local | --sql-out file.sql]
//
// --local writes to the local dev database (wrangler pages dev), otherwise to the remote D1 database.
// --sql-out only writes the SQL to a file (run it in the D1 console or through the API when wrangler has no D1 access).
import { execFileSync } from "node:child_process";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const local = args.includes("--local");
const name = opt("--name", "Koranga");
const secret = process.env.HUB_SECRET;
if (!secret || secret.length < 32) {
  console.error("HUB_SECRET (the panel's Pages secret, 32+ chars) must be set in the environment.");
  process.exit(1);
}

const ABC = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const group = () => Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join("");
const password = [group(), group(), group(), group()].join("-");
const b64u = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const tag = b64u(createHmac("sha256", secret).update(`pw:${password}`).digest());
const now = new Date().toISOString();
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// One agency user: update it when it exists, otherwise insert.
const sql = `UPDATE hub_users SET pw_tag = ${q(tag)}, name = ${q(name)}, updated_at = ${q(now)} WHERE client_id IS NULL;
INSERT INTO hub_users (id, client_id, name, pw_tag, created_at)
  SELECT ${q(randomUUID())}, NULL, ${q(name)}, ${q(tag)}, ${q(now)} WHERE NOT EXISTS (SELECT 1 FROM hub_users WHERE client_id IS NULL);`;

const sqlOut = opt("--sql-out", null);
if (sqlOut) {
  writeFileSync(sqlOut, sql);
  chmodSync(sqlOut, 0o600);
  console.log(`SQL written to ${sqlOut}. After running it, the agency password is: ${password}`);
  process.exit(0);
}

const dir = mkdtempSync(join(tmpdir(), "hub-"));
const file = join(dir, "agency.sql");
writeFileSync(file, sql);
try {
  const db = "lp-preview-j5v1-db";
  const extra = local ? ["--local", "--persist-to", "../.wrangler/state"] : ["--remote"];
  execFileSync("npx", ["wrangler", "d1", "execute", db, ...extra, "--file", file, "-y"], { cwd: new URL("../panel/", import.meta.url).pathname, stdio: ["ignore", "ignore", "inherit"] });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`Agency user "${name}" is ready. Password (shown once): ${password}`);

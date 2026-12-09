// Panel sessions: signed cookie {u: user id, k: password fingerprint, exp}. Changing a password ends its sessions.
import { type User, userById } from "./clients";
import { type Env, b64uText, hmac, safeEqual, textFromB64u } from "./common";

export const COOKIE = "klh_s";
export const SESSION_DAYS = 14;

const fingerprint = (u: User) => u.pw_tag.slice(0, 16);

export async function issueSession(env: Env, u: User) {
  const payload = b64uText(JSON.stringify({ u: u.id, k: fingerprint(u), exp: Date.now() + SESSION_DAYS * 864e5 }));
  return `${payload}.${await hmac(env.HUB_SECRET!, `session:${payload}`)}`;
}

export function cookieValue(req: Request, name: string) {
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

export async function readSession(env: Env, req: Request): Promise<User | null> {
  const [payload, sig] = cookieValue(req, COOKIE).split(".");
  if (!payload || !sig) return null;
  if (!safeEqual(sig, await hmac(env.HUB_SECRET!, `session:${payload}`))) return null;
  try {
    const { u, k, exp } = JSON.parse(textFromB64u(payload));
    if (typeof u !== "string" || typeof k !== "string" || typeof exp !== "number" || exp < Date.now()) return null;
    const user = await userById(env, u);
    if (!user || !safeEqual(k, fingerprint(user))) return null; // user removed or password changed
    if (user.client_id) {
      const c = await env.DB.prepare("SELECT active FROM hub_clients WHERE id = ?1").bind(user.client_id).first<{ active: number }>();
      if (!c?.active) return null; // client switched off
    }
    return user;
  } catch {
    return null;
  }
}

export const sessionCookie = (token: string, maxAge: number) => `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

const COOKIE_NAME = "jmf_dashboard_session";
const SESSION_MESSAGE = "jmf-dashboard-independent-access-v1";

type AuthEnv = {
  DASHBOARD_ACCESS_CODE?: string;
};

function getCookie(request: Request, name: string) {
  const cookies = request.headers.get("cookie") ?? "";
  for (const item of cookies.split(";")) {
    const [key, ...value] = item.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

async function sessionToken(secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(SESSION_MESSAGE));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function constantTimeEqual(left: string, right: string) {
  const encoder = new TextEncoder();
  const [leftHash, rightHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const a = new Uint8Array(leftHash);
  const b = new Uint8Array(rightHash);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

export async function isDashboardAuthorized(request: Request, env: AuthEnv) {
  if (request.headers.get("oai-authenticated-user-id")) return true;
  const secret = env.DASHBOARD_ACCESS_CODE?.trim();
  if (!secret) return false;
  const current = getCookie(request, COOKIE_NAME);
  return Boolean(current && await constantTimeEqual(current, await sessionToken(secret)));
}

export async function verifyAccessCode(candidate: string, env: AuthEnv) {
  const secret = env.DASHBOARD_ACCESS_CODE?.trim();
  return Boolean(secret && candidate && await constantTimeEqual(candidate, secret));
}

export async function createSessionCookie(env: AuthEnv) {
  const secret = env.DASHBOARD_ACCESS_CODE?.trim();
  if (!secret) throw new Error("La clave de acceso no está configurada.");
  const value = await sessionToken(secret);
  return `${COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

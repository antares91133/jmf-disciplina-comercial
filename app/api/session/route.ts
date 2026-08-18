import { env } from "cloudflare:workers";
import { clearSessionCookie, createSessionCookie, isDashboardAuthorized, verifyAccessCode } from "../../lib/dashboard-auth";

export const dynamic = "force-dynamic";

type RuntimeEnv = {
  DASHBOARD_ACCESS_CODE?: string;
};

export async function GET(request: Request) {
  return Response.json({ authenticated: await isDashboardAuthorized(request, env as unknown as RuntimeEnv) }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { code?: string };
  const runtime = env as unknown as RuntimeEnv;
  if (!await verifyAccessCode(body.code?.trim() ?? "", runtime)) {
    return Response.json({ error: "La clave no es correcta." }, { status: 401 });
  }
  return Response.json({ authenticated: true }, {
    headers: {
      "Cache-Control": "no-store",
      "Set-Cookie": await createSessionCookie(runtime),
    },
  });
}

export async function DELETE() {
  return Response.json({ authenticated: false }, {
    headers: { "Set-Cookie": clearSessionCookie(), "Cache-Control": "no-store" },
  });
}

import { env } from "cloudflare:workers";
import { isDashboardAuthorized } from "../../lib/dashboard-auth";

export const dynamic = "force-dynamic";

const NOTION_DATA_SOURCE_ID = "bfec188b-dad7-47c2-98e8-8253dc1e8fa9";
const NOTION_VERSION = "2026-03-11";
const activityTypes = new Set(["Prospección", "Llamada", "Seguimiento", "Reunión", "Tasación", "Visita", "Oferta", "Captación"]);
const activityResults = new Set(["Sin respuesta", "Conversación útil", "Reunión acordada", "Avance", "Rechazo"]);

type RuntimeEnv = {
  DB?: Database;
  NOTION_API_KEY?: string;
  DASHBOARD_ACCESS_CODE?: string;
};

type PreparedStatement = {
  bind(...values: unknown[]): PreparedStatement;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
};

type Database = {
  prepare(query: string): PreparedStatement;
  batch(statements: PreparedStatement[]): Promise<unknown>;
};

type ActivityPayload = {
  id?: string;
  createdAt?: string;
  type?: string;
  contact?: string;
  result?: string;
  duration?: number;
  nextAction?: string;
  dueDate?: string;
};

type ActivityRow = {
  id: string;
  createdAt: string;
  type: string;
  contact: string;
  result: string;
  duration: number;
  nextAction: string;
  dueDate: string;
  notionPageId: string | null;
  syncStatus: string;
};

function runtime() {
  return env as unknown as RuntimeEnv;
}

function getDatabase() {
  const database = runtime().DB;
  if (!database) throw new Error("La base compartida no está disponible.");
  return database;
}

function getUserId() {
  return "jesus-martin";
}

async function ensureSchema(database: Database) {
  await database.batch([
    database.prepare(`CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      type TEXT NOT NULL,
      contact TEXT NOT NULL,
      result TEXT NOT NULL,
      duration INTEGER NOT NULL,
      next_action TEXT NOT NULL,
      due_date TEXT NOT NULL,
      notion_page_id TEXT,
      sync_status TEXT NOT NULL DEFAULT 'awaiting_credentials',
      sync_error TEXT,
      updated_at TEXT NOT NULL
    )`),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_activities_user_created ON activities(user_id, created_at)"),
    database.prepare("CREATE INDEX IF NOT EXISTS idx_activities_sync_status ON activities(sync_status)"),
  ]);
}

function selectActivities(database: Database, userId: string) {
  return database.prepare(`SELECT
    id,
    created_at AS createdAt,
    type,
    contact,
    result,
    duration,
    next_action AS nextAction,
    due_date AS dueDate,
    notion_page_id AS notionPageId,
    sync_status AS syncStatus
    FROM activities
    WHERE user_id = ?
    ORDER BY datetime(created_at) DESC
    LIMIT 1000`).bind(userId).all<ActivityRow>();
}

async function sendToNotion(activity: ActivityRow, apiKey: string) {
  const response = await fetch("https://api.notion.com/v1/pages", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Notion-Version": NOTION_VERSION,
    },
    body: JSON.stringify({
      parent: { type: "data_source_id", data_source_id: NOTION_DATA_SOURCE_ID },
      properties: {
        "Actividad": { title: [{ type: "text", text: { content: `${activity.type} · ${activity.contact}`.slice(0, 2000) } }] },
        "Tipo": { select: { name: activity.type } },
        "Contacto u oportunidad": { rich_text: [{ type: "text", text: { content: activity.contact.slice(0, 2000) } }] },
        "Resultado": { select: { name: activity.result } },
        "Duración (min)": { number: activity.duration },
        "Próxima acción": { rich_text: [{ type: "text", text: { content: activity.nextAction.slice(0, 2000) } }] },
        "Fecha actividad": { date: { start: activity.createdAt } },
        "Fecha próxima acción": { date: { start: activity.dueDate } },
        "Estado próxima acción": { select: { name: "Pendiente" } },
        "Origen": { select: { name: "Dashboard" } },
        "Registro ID": { rich_text: [{ type: "text", text: { content: activity.id } }] },
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Notion respondió ${response.status}: ${detail.slice(0, 280)}`);
  }

  return await response.json() as { id: string };
}

async function syncOne(database: Database, activity: ActivityRow, apiKey: string) {
  try {
    const notionPage = await sendToNotion(activity, apiKey);
    await database.prepare("UPDATE activities SET notion_page_id = ?, sync_status = 'synced', sync_error = NULL, updated_at = ? WHERE id = ?")
      .bind(notionPage.id, new Date().toISOString(), activity.id)
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido de sincronización";
    await database.prepare("UPDATE activities SET sync_status = 'sync_error', sync_error = ?, updated_at = ? WHERE id = ?")
      .bind(message.slice(0, 500), new Date().toISOString(), activity.id)
      .run();
  }
}

async function syncPending(database: Database, userId: string, apiKey: string) {
  const pending = await database.prepare(`SELECT
    id,
    created_at AS createdAt,
    type,
    contact,
    result,
    duration,
    next_action AS nextAction,
    due_date AS dueDate,
    notion_page_id AS notionPageId,
    sync_status AS syncStatus
    FROM activities
    WHERE user_id = ? AND notion_page_id IS NULL
    ORDER BY datetime(created_at) ASC
    LIMIT 10`).bind(userId).all<ActivityRow>();

  for (const activity of pending.results) await syncOne(database, activity, apiKey);
}

export async function GET(request: Request) {
  try {
    if (!await isDashboardAuthorized(request, runtime())) return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
    const database = getDatabase();
    const userId = getUserId();
    await ensureSchema(database);
    const apiKey = runtime().NOTION_API_KEY?.trim();
    if (apiKey) await syncPending(database, userId, apiKey);
    const rows = await selectActivities(database, userId);
    return Response.json({ activities: rows.results, notionConnected: Boolean(apiKey) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudieron cargar las actividades.";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!await isDashboardAuthorized(request, runtime())) return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
    const payload = await request.json() as ActivityPayload;
    const id = payload.id?.trim() || crypto.randomUUID();
    const createdAt = payload.createdAt && !Number.isNaN(Date.parse(payload.createdAt)) ? payload.createdAt : new Date().toISOString();
    const contact = payload.contact?.trim() ?? "";
    const nextAction = payload.nextAction?.trim() ?? "";
    const dueDate = payload.dueDate?.trim() ?? "";
    const duration = Number(payload.duration);

    if (!activityTypes.has(payload.type ?? "") || !activityResults.has(payload.result ?? "") || !contact || !nextAction || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(duration) || duration < 1 || duration > 480) {
      return Response.json({ error: "Los datos de la actividad son inválidos." }, { status: 400 });
    }

    const database = getDatabase();
    const userId = getUserId();
    const apiKey = runtime().NOTION_API_KEY?.trim();
    const now = new Date().toISOString();
    await ensureSchema(database);
    await database.prepare(`INSERT INTO activities (
      id, user_id, created_at, type, contact, result, duration, next_action, due_date, sync_status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING`).bind(
      id, userId, createdAt, payload.type, contact, payload.result, Math.round(duration), nextAction, dueDate,
      apiKey ? "pending" : "awaiting_credentials", now,
    ).run();

    let activity: ActivityRow = {
      id,
      createdAt,
      type: payload.type!,
      contact,
      result: payload.result!,
      duration: Math.round(duration),
      nextAction,
      dueDate,
      notionPageId: null,
      syncStatus: apiKey ? "pending" : "awaiting_credentials",
    };
    if (apiKey) await syncOne(database, activity, apiKey);
    const stored = await database.prepare(`SELECT id, created_at AS createdAt, type, contact, result, duration, next_action AS nextAction, due_date AS dueDate, notion_page_id AS notionPageId, sync_status AS syncStatus FROM activities WHERE id = ? AND user_id = ?`).bind(id, userId).first<ActivityRow>();
    if (stored) activity = stored;

    return Response.json({ activity, notionConnected: Boolean(apiKey) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar la actividad.";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    if (!await isDashboardAuthorized(request, runtime())) return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
    const id = new URL(request.url).searchParams.get("id")?.trim();
    if (!id) return Response.json({ error: "Falta el identificador." }, { status: 400 });

    const database = getDatabase();
    const userId = getUserId();
    await ensureSchema(database);
    const existing = await database.prepare("SELECT notion_page_id AS notionPageId FROM activities WHERE id = ? AND user_id = ?").bind(id, userId).first<{ notionPageId: string | null }>();
    if (!existing) return Response.json({ error: "Registro inexistente." }, { status: 404 });

    const apiKey = runtime().NOTION_API_KEY?.trim();
    if (existing.notionPageId && apiKey) {
      const response = await fetch(`https://api.notion.com/v1/pages/${existing.notionPageId}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Notion-Version": NOTION_VERSION },
        body: JSON.stringify({ archived: true }),
      });
      if (!response.ok) return Response.json({ error: "No se pudo archivar el registro en Notion." }, { status: 502 });
    }

    await database.prepare("DELETE FROM activities WHERE id = ? AND user_id = ?").bind(id, userId).run();
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo eliminar la actividad.";
    return Response.json({ error: message }, { status: 500 });
  }
}

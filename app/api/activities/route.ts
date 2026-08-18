import { env } from "cloudflare:workers";
import { isDashboardAuthorized } from "../../lib/dashboard-auth";

export const dynamic = "force-dynamic";

const TOUCHES_DATA_SOURCE_ID = "2a1716af-c1cf-8046-805b-000b99a670df";
const NOTION_VERSION = "2026-03-11";

const activityTypes = new Set(["Prospección", "Llamada", "Seguimiento", "Reunión", "Tasación", "Visita", "Oferta", "Captación"]);
const activityResults = new Set(["Sin respuesta", "Conversación útil", "Reunión acordada", "Avance", "Rechazo"]);

type RuntimeEnv = {
  NOTION_API_KEY?: string;
  DASHBOARD_ACCESS_CODE?: string;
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

type NotionProperty = {
  type?: string;
  title?: Array<{ plain_text?: string }>;
  rich_text?: Array<{ plain_text?: string }>;
  select?: { name?: string } | null;
  date?: { start?: string | null } | null;
  created_time?: string;
};

type NotionPage = {
  id: string;
  url: string;
  created_time: string;
  properties: Record<string, NotionProperty>;
};

function runtime() {
  return env as unknown as RuntimeEnv;
}

function notionHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "Notion-Version": NOTION_VERSION,
  };
}

function richText(property: NotionProperty | undefined, key: "title" | "rich_text") {
  return (property?.[key] ?? []).map((part) => part.plain_text ?? "").join("").trim();
}

function selectName(property: NotionProperty | undefined) {
  return property?.select?.name?.trim() ?? "";
}

function dateStart(property: NotionProperty | undefined) {
  return property?.date?.start?.trim() ?? "";
}

function timestamp(value: string, fallback: string) {
  if (!value) return fallback;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00-03:00` : value;
}

function dateOnly(value: string) {
  return value ? value.slice(0, 10) : "";
}

function mapType(value: string) {
  const types: Record<string, string> = {
    "P-LIST": "Prospección",
    WP: "Seguimiento",
    CALL: "Llamada",
    "1 A 1": "Reunión",
    EMAIL: "Seguimiento",
    VISITA: "Visita",
    "ACM / TASACIÓN": "Tasación",
    SEGUIMIENTO: "Seguimiento",
    DOCUMENTO: "Seguimiento",
    OTRO: "Seguimiento",
  };
  return types[value] ?? "Seguimiento";
}

function mapResult(value: string) {
  const results: Record<string, string> = {
    Contactado: "Conversación útil",
    "Sin respuesta": "Sin respuesta",
    Interesado: "Reunión acordada",
    Seguimiento: "Avance",
    Reprogramado: "Avance",
    "No interesado": "Rechazo",
    Otro: "Avance",
  };
  return results[value] ?? "Sin respuesta";
}

function notionType(value: string) {
  const types: Record<string, string> = {
    Prospección: "P-LIST",
    Llamada: "CALL",
    Seguimiento: "SEGUIMIENTO",
    Reunión: "1 A 1",
    Tasación: "ACM / TASACIÓN",
    Visita: "VISITA",
    Oferta: "OTRO",
    Captación: "P-LIST",
  };
  return types[value] ?? "OTRO";
}

function notionResult(value: string) {
  const results: Record<string, string> = {
    "Sin respuesta": "Sin respuesta",
    "Conversación útil": "Contactado",
    "Reunión acordada": "Interesado",
    Avance: "Seguimiento",
    Rechazo: "No interesado",
  };
  return results[value] ?? "Otro";
}

function toActivity(page: NotionPage) {
  const properties = page.properties;
  const touchType = selectName(properties.TIPO);
  const contact = richText(properties.ACTIVIDAD, "title") || "Touche sin título";
  const status = selectName(properties["ESTADO ACTIVIDAD"]) || "Pendiente";
  const touchDate = dateStart(properties["FECHA TOUCHE"]);
  const nextDate = dateStart(properties["NEXT TOUCHE"]);
  const nextObjective = richText(properties["SIGUIENTE OBJETIVO"], "rich_text");
  const summary = richText(properties["SÍNTESIS"], "rich_text");
  const durationMatch = summary.match(/Duración registrada:\s*(\d+)\s*min/i);

  return {
    id: page.id,
    createdAt: timestamp(touchDate, page.created_time),
    type: mapType(touchType),
    touchType,
    contact,
    result: mapResult(selectName(properties.RESULTADO)),
    duration: durationMatch ? Number(durationMatch[1]) : 0,
    nextAction: nextObjective || (status === "Pendiente" ? contact : ""),
    dueDate: dateOnly(status === "Pendiente" ? touchDate : nextDate),
    notionPageId: page.id,
    notionUrl: page.url,
    syncStatus: "synced",
    status,
    priority: selectName(properties.PRIORIDAD),
    summary,
    source: "TOUCHES",
  };
}

async function queryTouches(apiKey: string) {
  const pages: NotionPage[] = [];
  let cursor: string | undefined;

  for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
    const response = await fetch(`https://api.notion.com/v1/data_sources/${TOUCHES_DATA_SOURCE_ID}/query`, {
      method: "POST",
      headers: notionHeaders(apiKey),
      body: JSON.stringify({
        page_size: 100,
        sorts: [{ property: "FECHA TOUCHE", direction: "descending" }],
        ...(cursor ? { start_cursor: cursor } : {}),
      }),
    });
    if (!response.ok) throw new Error(`Notion TOUCHES respondió ${response.status}.`);
    const payload = await response.json() as { results?: NotionPage[]; has_more?: boolean; next_cursor?: string | null };
    pages.push(...(payload.results ?? []));
    if (!payload.has_more || !payload.next_cursor) break;
    cursor = payload.next_cursor;
  }

  return pages.map(toActivity);
}

export async function GET(request: Request) {
  try {
    const config = runtime();
    if (!await isDashboardAuthorized(request, config)) return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
    const apiKey = config.NOTION_API_KEY?.trim();
    if (!apiKey) return Response.json({ error: "La conexión con TOUCHES no está configurada." }, { status: 503 });
    const activities = await queryTouches(apiKey);
    return Response.json({ activities, notionConnected: true, source: "TOUCHES" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo leer la base TOUCHES.";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const config = runtime();
    if (!await isDashboardAuthorized(request, config)) return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
    const apiKey = config.NOTION_API_KEY?.trim();
    if (!apiKey) return Response.json({ error: "La conexión con TOUCHES no está configurada." }, { status: 503 });

    const payload = await request.json() as ActivityPayload;
    const contact = payload.contact?.trim() ?? "";
    const nextAction = payload.nextAction?.trim() ?? "";
    const dueDate = payload.dueDate?.trim() ?? "";
    const duration = Number(payload.duration);
    const createdAt = payload.createdAt && !Number.isNaN(Date.parse(payload.createdAt)) ? payload.createdAt : new Date().toISOString();
    if (!activityTypes.has(payload.type ?? "") || !activityResults.has(payload.result ?? "") || !contact || !nextAction || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(duration) || duration < 1 || duration > 480) {
      return Response.json({ error: "Los datos de la actividad son inválidos." }, { status: 400 });
    }

    const response = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: notionHeaders(apiKey),
      body: JSON.stringify({
        parent: { type: "data_source_id", data_source_id: TOUCHES_DATA_SOURCE_ID },
        properties: {
          ACTIVIDAD: { title: [{ type: "text", text: { content: contact.slice(0, 2000) } }] },
          TIPO: { select: { name: notionType(payload.type!) } },
          "ESTADO ACTIVIDAD": { select: { name: "Realizada" } },
          RESULTADO: { select: { name: notionResult(payload.result!) } },
          "FECHA TOUCHE": { date: { start: createdAt } },
          "SÍNTESIS": { rich_text: [{ type: "text", text: { content: `Duración registrada: ${Math.round(duration)} min · Cargado desde dashboard` } }] },
          "SIGUIENTE OBJETIVO": { rich_text: [{ type: "text", text: { content: nextAction.slice(0, 2000) } }] },
          "NEXT TOUCHE": { date: { start: dueDate } },
        },
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Notion TOUCHES respondió ${response.status}: ${detail.slice(0, 240)}`);
    }
    const page = await response.json() as NotionPage;
    return Response.json({ activity: toActivity(page), notionConnected: true, source: "TOUCHES" }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar la actividad en TOUCHES.";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const config = runtime();
    if (!await isDashboardAuthorized(request, config)) return Response.json({ error: "Acceso no autorizado." }, { status: 401 });
    const apiKey = config.NOTION_API_KEY?.trim();
    const id = new URL(request.url).searchParams.get("id")?.trim();
    if (!apiKey || !id) return Response.json({ error: "No se puede archivar el registro." }, { status: 400 });
    const response = await fetch(`https://api.notion.com/v1/pages/${id}`, {
      method: "PATCH",
      headers: notionHeaders(apiKey),
      body: JSON.stringify({ in_trash: true }),
    });
    if (!response.ok) return Response.json({ error: "No se pudo archivar el registro en TOUCHES." }, { status: 502 });
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo archivar el registro.";
    return Response.json({ error: message }, { status: 500 });
  }
}

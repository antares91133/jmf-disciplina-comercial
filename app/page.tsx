"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";

type Period = "today" | "week" | "month" | "quarter";
type FunnelKey = "owners" | "buyers";
type Theme = "system" | "light" | "dark";
type ActivityType = "Prospección" | "Llamada" | "Seguimiento" | "Reunión" | "Tasación" | "Visita" | "Oferta" | "Captación";
type ActivityResult = "Sin respuesta" | "Conversación útil" | "Reunión acordada" | "Avance" | "Rechazo";

type Activity = {
  id: string;
  createdAt: string;
  type: ActivityType;
  contact: string;
  result: ActivityResult;
  duration: number;
  nextAction: string;
  dueDate: string;
  notionPageId?: string | null;
  notionUrl?: string;
  syncStatus?: string;
  status?: "Pendiente" | "Realizada" | "Cancelada";
  priority?: string;
  summary?: string;
  source?: "TOUCHES";
  touchType?: string;
};

type StoredState = {
  activities?: Activity[];
  priorities: Record<string, boolean>;
  dismissedAlerts: string[];
  completedActions: string[];
  theme: Theme;
  demoMode: boolean;
  dateKey: string;
};

const STORAGE_KEY = "jmf-discipline-dashboard-v1";

function writeStoredState(state: StoredState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

const periodData = {
  today: {
    label: "Hoy",
    completed: 8,
    planned: 12,
    conversations: [6, 10],
    followups: [5, 7],
    focus: [2, 3],
    labels: ["08", "10", "12", "14", "16"],
    actual: [1, 3, 2, 2, 0],
    plan: [2, 3, 2, 3, 2],
  },
  week: {
    label: "Semana",
    completed: 20,
    planned: 27,
    conversations: [18, 25],
    followups: [12, 15],
    focus: [3, 4],
    labels: ["Lun", "Mar", "Mié", "Jue", "Vie–Dom"],
    actual: [7, 5, 3, 3, 2],
    plan: [6, 5, 5, 5, 6],
  },
  month: {
    label: "Mes",
    completed: 82,
    planned: 100,
    conversations: [71, 80],
    followups: [48, 52],
    focus: [15, 16],
    labels: ["S1", "S2", "S3", "S4", "S5"],
    actual: [20, 22, 19, 21, 0],
    plan: [20, 20, 20, 20, 20],
  },
  quarter: {
    label: "Trimestre",
    completed: 246,
    planned: 300,
    conversations: [213, 240],
    followups: [144, 156],
    focus: [45, 48],
    labels: ["Mes 1", "Mes 2", "Mes 3"],
    actual: [84, 81, 81],
    plan: [100, 100, 100],
  },
};

const touchTypes = [
  { key: "P-LIST", label: "P-LIST", detail: "Prospección de base", accent: "#3b82f6" },
  { key: "WP", label: "WP", detail: "WhatsApp", accent: "#22c55e" },
  { key: "CALL", label: "CALL", detail: "Llamadas", accent: "#8b5cf6" },
  { key: "1 A 1", label: "1 A 1", detail: "Reuniones personales", accent: "#ec4899" },
  { key: "EMAIL", label: "EMAIL", detail: "Correos enviados", accent: "#06b6d4" },
  { key: "VISITA", label: "VISITA", detail: "Visitas a propiedades", accent: "#f59e0b" },
  { key: "ACM / TASACIÓN", label: "ACM / TASACIÓN", detail: "Análisis y tasaciones", accent: "#d4a84f" },
  { key: "SEGUIMIENTO", label: "SEGUIMIENTO", detail: "Seguimientos comerciales", accent: "#14b8a6" },
  { key: "DOCUMENTO", label: "DOCUMENTO", detail: "Gestión documental", accent: "#64748b" },
  { key: "OTRO", label: "OTRO", detail: "Otras acciones", accent: "#f97316" },
] as const;

const navigation = [
  ["◉", "Hoy", "today-section"],
  ["⌁", "Actividad", "activity-section"],
  ["◇", "Embudo", "funnel-section"],
  ["▥", "Cartera", "portfolio-section"],
  ["$", "Resultados", "results-section"],
  ["✓", "Control", "control-section"],
] as const;

const priorities = [
  { id: "valuation", title: "Confirmar tasación · Núñez", meta: "09:30 · Propietaria calificada" },
  { id: "proposal", title: "Presentar propuesta · Lomas", meta: "12:00 · Captación exclusiva" },
  { id: "reservation", title: "Destrabar reserva · Palermo", meta: "16:30 · Documentación pendiente" },
];

const funnels = {
  owners: {
    label: "propietarios",
    stages: [
      ["Prospectos", "42", "Base activa"],
      ["Conversación útil", "25", "60% · 2 d"],
      ["Tasación", "10", "40% · 4 d"],
      ["Propuesta", "5", "50% · 6 d"],
      ["Captación", "3", "60% · 3 d"],
    ],
    bottleneck: "Cuello de botella: 5 propuestas; 2 sin próxima acción fechada.",
    bottleneckIndex: 3,
  },
  buyers: {
    label: "compradores",
    stages: [
      ["Leads", "36", "Base activa"],
      ["Calificados", "21", "58% · 1 d"],
      ["Visitas", "12", "57% · 5 d"],
      ["Ofertas", "4", "33% · 7 d"],
      ["Reservas", "2", "50% · 4 d"],
    ],
    bottleneck: "Cuello de botella: visita → oferta en 33%; revisar calificación y feedback.",
    bottleneckIndex: 3,
  },
} as const;

const alerts = [
  { id: "late-followups", tone: "danger", icon: "!", title: "3 seguimientos vencidos", detail: "Resolver antes de sumar tareas nuevas." },
  { id: "no-next-action", tone: "warning", icon: "⌛", title: "2 oportunidades sin próxima acción", detail: "Definir fecha o cerrar como perdido." },
  { id: "concentration", tone: "neutral", icon: "▥", title: "Paraguay 1571 concentra 58%", detail: "Riesgo de exposición del valor en venta." },
];

const nextActions = [
  { id: "laura", who: "Laura · propietaria", context: "Núñez · captación", action: "Llamar y confirmar tasación", detail: "Último contacto hace 3 días", due: "Vencido 1 d", late: true },
  { id: "paraguay", who: "Paraguay 1571", context: "Venta · cartera", action: "Enviar reporte al propietario", detail: "Revisar consultas y precio", due: "Hoy 12:30", late: false },
  { id: "marcos", who: "Marcos · comprador", context: "Palermo · reserva", action: "Solicitar documentación faltante", detail: "Comisión potencial en riesgo", due: "Hoy 16:30", late: false },
];

const consistency = [
  [92, 88, 76, 85, 58],
  [79, 90, 84, 73, 89],
  [94, 61, 78, 86, 91],
  [88, 82, 85, 81, 74],
];

const demoActivities: Activity[] = [
  { id: "demo-1", createdAt: "2026-08-17T09:14:00-03:00", type: "Seguimiento", contact: "Laura · Núñez", result: "Conversación útil", duration: 12, nextAction: "Confirmar tasación", dueDate: "2026-08-18" },
  { id: "demo-2", createdAt: "2026-08-17T11:40:00-03:00", type: "Llamada", contact: "Marcos · Palermo", result: "Avance", duration: 8, nextAction: "Pedir documentación", dueDate: "2026-08-17" },
  { id: "demo-3", createdAt: "2026-08-17T14:48:00-03:00", type: "Prospección", contact: "Base propia · Zona Norte", result: "Reunión acordada", duration: 45, nextAction: "Preparar entrevista", dueDate: "2026-08-20" },
];

const emptyForm = {
  type: "Seguimiento" as ActivityType,
  contact: "",
  result: "Conversación útil" as ActivityResult,
  duration: "15",
  nextAction: "",
  dueDate: "",
};

function MetricCard({ label, value, total, status, tone = "blue", note }: { label: string; value: number; total: number; status: string; tone?: "blue" | "green" | "gold"; note: string }) {
  const percentage = Math.min(100, Math.round((value / total) * 100));
  return (
    <article className="metric-card">
      <div className="metric-heading"><span>{label}</span><span className={`metric-status ${tone}`}>{status}</span></div>
      <p className="metric-value">{value}<small> / {total}</small></p>
      <div className="progress-track" role="progressbar" aria-label={`${label}: ${value} de ${total}`} aria-valuenow={Math.min(value, total)} aria-valuemin={0} aria-valuemax={total}>
        <span className={`progress-fill ${tone}`} style={{ width: `${percentage}%` }} />
      </div>
      <p className="metric-note">{note}</p>
    </article>
  );
}

function goalStatus(value: number, total: number) {
  if (value > total) return `+${value - total} sobre meta`;
  if (value === total) return "Meta cumplida";
  return `${total - value} faltan`;
}

function formatTime(value: string) {
  const { hour, minute } = getArgentinaParts(new Date(value));
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function getArgentinaParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

function getDateKey(date: Date) {
  const { year, month, day } = getArgentinaParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getCalendarDay(date: Date) {
  const { year, month, day } = getArgentinaParts(date);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function getCalendarDayFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function getDueLabel(value: string, todayKey: string) {
  const difference = getCalendarDayFromKey(value) - getCalendarDayFromKey(todayKey);
  if (difference < 0) return { label: `Vencida ${Math.abs(difference)} d`, late: true };
  if (difference === 0) return { label: "Hoy", late: false };
  if (difference === 1) return { label: "Mañana", late: false };
  return { label: `En ${difference} d`, late: false };
}

function isInPeriod(activity: Activity, period: Period) {
  const now = new Date();
  const date = new Date(activity.createdAt);
  const nowParts = getArgentinaParts(now);
  const dateParts = getArgentinaParts(date);
  const nowDay = getCalendarDay(now);
  const activityDay = getCalendarDay(date);
  if (activityDay > nowDay) return false;
  if (period === "today") return activityDay === nowDay;
  if (period === "week") {
    const currentDayOfWeek = new Date(nowDay * 86_400_000).getUTCDay();
    const mondayOffset = (currentDayOfWeek + 6) % 7;
    return activityDay >= nowDay - mondayOffset;
  }
  if (period === "month") return dateParts.year === nowParts.year && dateParts.month === nowParts.month;
  return dateParts.year === nowParts.year && Math.floor((dateParts.month - 1) / 3) === Math.floor((nowParts.month - 1) / 3);
}

function getActivityBucketIndex(activity: Activity, period: Period) {
  const parts = getArgentinaParts(new Date(activity.createdAt));
  if (period === "today") {
    if (parts.hour < 10) return 0;
    if (parts.hour < 12) return 1;
    if (parts.hour < 14) return 2;
    if (parts.hour < 16) return 3;
    return 4;
  }
  if (period === "week") {
    const dayOfWeek = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
    const mondayIndex = (dayOfWeek + 6) % 7;
    return Math.min(4, mondayIndex);
  }
  if (period === "month") return Math.min(4, Math.floor((parts.day - 1) / 7));
  return (parts.month - 1) % 3;
}

export default function Home() {
  const [period, setPeriod] = useState<Period>("week");
  const [funnelKey, setFunnelKey] = useState<FunnelKey>("owners");
  const [activeSection, setActiveSection] = useState("today-section");
  const [activities, setActivities] = useState<Activity[]>([]);
  const [priorityState, setPriorityState] = useState<Record<string, boolean>>({});
  const [dismissedAlerts, setDismissedAlerts] = useState<string[]>([]);
  const [completedActions, setCompletedActions] = useState<string[]>([]);
  const [theme, setTheme] = useState<Theme>("system");
  const [demoMode, setDemoMode] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState<"success" | "error">("success");
  const [storageIssue, setStorageIssue] = useState("");
  const [connectionState, setConnectionState] = useState<"loading" | "connected" | "offline">("loading");
  const [notionConnected, setNotionConnected] = useState(false);
  const [accessState, setAccessState] = useState<"checking" | "locked" | "unlocked">("checking");
  const [accessCode, setAccessCode] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let parsedState: Partial<StoredState> | null = null;
    let readIssue = "";
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) parsedState = JSON.parse(raw) as Partial<StoredState>;
    } catch {
      readIssue = "No pudimos leer el almacenamiento local. Los datos existentes no fueron sobrescritos.";
    }

    queueMicrotask(() => {
      const stored = parsedState;
      if (stored) {
        if (stored.dateKey === getDateKey(new Date())) {
          if (stored.priorities) setPriorityState(stored.priorities);
          if (Array.isArray(stored.dismissedAlerts)) setDismissedAlerts(stored.dismissedAlerts);
          if (Array.isArray(stored.completedActions)) setCompletedActions(stored.completedActions);
        }
        if (stored.theme) setTheme(stored.theme);
      }
      if (readIssue) {
        setStorageIssue(readIssue);
      }
      setHydrated(true);
    });

    async function loadSharedActivities() {
      try {
        let response = await fetch("/api/activities", { cache: "no-store" });
        if (response.status === 401) {
          setAccessState("locked");
          setConnectionState("offline");
          return;
        }
        let payload = await response.json() as { activities?: Activity[]; notionConnected?: boolean; error?: string };
        if (!response.ok) throw new Error(payload.error || "No se pudo abrir TOUCHES.");

        setActivities(payload.activities ?? []);
        setNotionConnected(Boolean(payload.notionConnected));
        setAccessState("unlocked");
        setConnectionState("connected");
        setStorageIssue("");
      } catch (error) {
        const message = error instanceof Error ? error.message : "No se pudo conectar con TOUCHES.";
        setConnectionState("offline");
        setStorageIssue(message);
      }
    }

    void loadSharedActivities();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const state: StoredState = { priorities: priorityState, dismissedAlerts, completedActions, theme, demoMode, dateKey: getDateKey(new Date()) };
    const saved = writeStoredState(state);
    queueMicrotask(() => {
      if (!saved) setStorageIssue("El navegador no pudo guardar tus preferencias visuales. Las actividades siguen seguras en la base compartida.");
    });
  }, [completedActions, demoMode, dismissedAlerts, hydrated, priorityState, theme]);

  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!formOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => firstFieldRef.current?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFormOpen(false);
        setForm(emptyForm);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [formOpen]);

  const scopedActivities = useMemo(() => activities.filter((activity) => activity.status !== "Pendiente" && activity.status !== "Cancelada" && isInPeriod(activity, period)), [activities, period]);
  const periodTemplate = periodData[period];
  const currentParts = getArgentinaParts(new Date());
  const quarterStartMonth = Math.floor((currentParts.month - 1) / 3) * 3;
  const quarterLabels = [0, 1, 2].map((offset) => new Intl.DateTimeFormat("es-AR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(currentParts.year, quarterStartMonth + offset, 1))).replace(".", ""));
  const template = period === "quarter" ? { ...periodTemplate, labels: quarterLabels } : periodTemplate;
  const base = demoMode ? template : {
    ...template,
    completed: 0,
    conversations: [0, template.conversations[1]],
    followups: [0, template.followups[1]],
    focus: [0, template.focus[1]],
    actual: template.actual.map(() => 0),
  };
  const conversationAdds = scopedActivities.filter((activity) => ["Conversación útil", "Reunión acordada", "Avance"].includes(activity.result)).length;
  const followupAdds = scopedActivities.filter((activity) => activity.type === "Seguimiento").length;
  const focusAdds = scopedActivities.filter((activity) => activity.type === "Prospección" && (demoMode ? activity.duration >= 30 : true)).length;
  const completed = base.completed + scopedActivities.length;
  const conversationValue = base.conversations[0] + conversationAdds;
  const followupValue = base.followups[0] + followupAdds;
  const focusValue = base.focus[0] + focusAdds;
  const priorityCount = priorities.filter((priority) => priorityState[priority.id]).length;
  const planRate = Math.min(1, completed / base.planned);
  const followRate = Math.min(1, followupValue / base.followups[1]);
  const focusRate = Math.min(1, focusValue / base.focus[1]);
  const priorityRate = Math.min(1, priorityCount / priorities.length);
  const controlledScore = planRate * 35 + followRate * 25 + focusRate * 20;
  const score = Math.round(demoMode ? controlledScore + priorityRate * 20 : planRate * 44 + followRate * 31 + focusRate * 25);
  const actualBars = [...base.actual];
  scopedActivities.forEach((activity) => { actualBars[getActivityBucketIndex(activity, period)] += 1; });
  const maximum = Math.max(...actualBars, ...base.plan, 1);
  const touchTypeCharts = touchTypes.map((touchType) => {
    const matching = scopedActivities.filter((activity) => activity.touchType === touchType.key);
    const bars = template.labels.map(() => 0);
    matching.forEach((activity) => { bars[getActivityBucketIndex(activity, period)] += 1; });
    return { ...touchType, total: matching.length, bars, maximum: Math.max(...bars, 1) };
  });
  const totalTouchesInPeriod = scopedActivities.length;
  const typedTouchesInPeriod = touchTypeCharts.reduce((sum, chart) => sum + chart.total, 0);
  const untypedTouchesInPeriod = totalTouchesInPeriod - typedTouchesInPeriod;
  const funnel = funnels[funnelKey];
  const visibleAlerts = alerts.filter((alert) => !dismissedAlerts.includes(alert.id));
  const visibleActions = nextActions.filter((action) => !completedActions.includes(action.id));
  const recentActivities = [...activities, ...(demoMode ? demoActivities : [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4);
  const localNextActions = useMemo(() => activities
    .filter((activity) => activity.status === "Pendiente" && activity.nextAction && activity.dueDate)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)), [activities]);
  const todayKey = getDateKey(new Date());
  const overdueLocalActions = localNextActions.filter((activity) => activity.dueDate < todayKey);
  const todayLocalActions = localNextActions.filter((activity) => activity.dueDate === todayKey);
  const todayLabel = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

  function showToast(message: string, tone: "success" | "error" = "success") {
    setToastTone(tone);
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  async function unlockDashboard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessCode.trim()) return;
    setLoggingIn(true);
    setLoginError("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: accessCode.trim() }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "No se pudo validar la clave.");
      window.location.reload();
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "No se pudo validar la clave.");
      setLoggingIn(false);
    }
  }

  function goToSection(sectionId: string) {
    setActiveSection(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function submitActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const duration = Number(form.duration);
    if (!form.contact.trim() || !form.nextAction.trim() || !form.dueDate || !Number.isFinite(duration) || duration < 1) {
      showToast("Revisá los campos obligatorios antes de guardar", "error");
      return;
    }
    const activity: Activity = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      type: form.type,
      contact: form.contact.trim(),
      result: form.result,
      duration,
      nextAction: form.nextAction.trim(),
      dueDate: form.dueDate,
    };
    try {
      const response = await fetch("/api/activities", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(activity) });
      const payload = await response.json() as { activity?: Activity; notionConnected?: boolean; error?: string };
      if (!response.ok || !payload.activity) throw new Error(payload.error || "No se pudo guardar la actividad.");
      setActivities((current) => [payload.activity!, ...current.filter((item) => item.id !== payload.activity!.id)]);
      setNotionConnected(Boolean(payload.notionConnected));
      setConnectionState("connected");
      setStorageIssue("");
      setForm(emptyForm);
      setFormOpen(false);
      showToast(payload.activity.syncStatus === "synced" ? "Actividad guardada directamente en TOUCHES" : "Actividad guardada");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo guardar la actividad.";
      setConnectionState("offline");
      setStorageIssue(message);
      showToast("La actividad no se guardó. Reintentá cuando haya conexión", "error");
    }
  }

  function exportLocalData() {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), activities, priorities: priorityState }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `actividad-inmobiliaria-${getDateKey(new Date())}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("Copia JSON exportada");
  }

  async function deleteLocalActivity(id: string) {
    try {
      const response = await fetch(`/api/activities?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "No se pudo eliminar el registro.");
      setActivities((current) => current.filter((activity) => activity.id !== id));
      showToast("Registro eliminado de la base compartida");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo eliminar el registro.";
      setStorageIssue(message);
      showToast("No se pudo eliminar el registro", "error");
    }
  }

  async function retryPersistence() {
    setConnectionState("loading");
    try {
      const response = await fetch("/api/activities", { cache: "no-store" });
      const payload = await response.json() as { activities?: Activity[]; notionConnected?: boolean; error?: string };
      if (!response.ok) throw new Error(payload.error || "No se pudo abrir TOUCHES.");
      setActivities(payload.activities ?? []);
      setNotionConnected(Boolean(payload.notionConnected));
      setConnectionState("connected");
      setStorageIssue("");
      showToast("TOUCHES actualizado");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo recuperar la conexión.";
      setConnectionState("offline");
      setStorageIssue(message);
      showToast("La conexión todavía no está disponible", "error");
    }
  }

  const nextTheme: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
  const themeLabel: Record<Theme, string> = { system: "Tema: sistema", light: "Tema: claro", dark: "Tema: oscuro" };

  return (
    <main className="dashboard-shell">
      {accessState !== "unlocked" && (
        <section className="access-gate" aria-label="Acceso privado al dashboard">
          <form className="access-card" onSubmit={unlockDashboard}>
            <img src="/logo-light.jpg" alt="Jesús Martín Frade" />
            <p className="eyebrow">ACCESO INDEPENDIENTE</p>
            <h1>Centro de disciplina comercial</h1>
            <p>Ingresá tu clave personal para abrir el dashboard desde cualquier equipo.</p>
            {accessState === "checking" ? <div className="access-loading" role="status">Verificando acceso…</div> : <>
              <label htmlFor="dashboard-code">Clave de acceso</label>
              <input id="dashboard-code" type="password" autoComplete="current-password" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} autoFocus required />
              {loginError && <div className="access-error" role="alert">{loginError}</div>}
              <button className="primary-button" type="submit" disabled={loggingIn}>{loggingIn ? "Ingresando…" : "Ingresar"}</button>
            </>}
            <small>Jesús Martín · Agente Inmobiliario · 11-36587881</small>
          </form>
        </section>
      )}
      <aside className="sidebar" aria-label="Navegación principal">
        <div className="brand-block">
          <picture><source media="(prefers-color-scheme: dark)" srcSet="/logo-dark.jpg" /><img src="/logo-light.jpg" alt="Logo Jesús Martín Frade" /></picture>
          <span>Centro de mando</span>
        </div>
        <nav className="main-navigation">
          {navigation.map(([icon, label, sectionId]) => (
            <button className={activeSection === sectionId ? "active" : ""} type="button" key={sectionId} aria-current={activeSection === sectionId ? "page" : undefined} onClick={() => goToSection(sectionId)}>
              <span aria-hidden="true">{icon}</span><b>{label}</b>
            </button>
          ))}
        </nav>
        <p className="system-rule"><strong>Regla del sistema</strong>Toda oportunidad activa debe tener próxima acción y fecha.</p>
      </aside>

      <section className="dashboard-content">
        <header className="dashboard-header" id="today-section">
          <div>
            <p className="eyebrow">{todayLabel}</p>
            <h1>Disciplina comercial</h1>
            <p>Lo controlable primero. Los resultados, después.</p>
          </div>
          <div className="header-actions">
            <button className="theme-button" type="button" onClick={() => setTheme(nextTheme[theme])}>{themeLabel[theme]}</button>
            <div className="profile-block">
              <img src="/jesus-martin.jpg" alt="Jesús Martín" />
              <span><strong>Jesús Martín</strong><small>AGENTE INMOBILIARIO · <a href="tel:1136587881">11-36587881</a></small></span>
            </div>
          </div>
        </header>

        <div className="toolbar">
          <div className="mode-cluster"><span className="mode-label">◆ {demoMode ? "DEMO · muestra + datos de TOUCHES" : "MODO REAL · solo datos de TOUCHES"}</span><button className="text-button" type="button" onClick={() => { setDemoMode((current) => !current); showToast(demoMode ? "Ahora las métricas usan solo TOUCHES" : "Vista de demostración restaurada"); }}>{demoMode ? "Usar solo TOUCHES" : "Ver demostración"}</button></div>
          <div className="period-control" role="group" aria-label="Período">
            {(Object.keys(periodData) as Period[]).map((key) => <button type="button" key={key} aria-pressed={period === key} onClick={() => setPeriod(key)}>{periodData[key].label}</button>)}
          </div>
          <div className="toolbar-actions"><span className={`source-label source-${connectionState}`}>{connectionState === "loading" ? "Leyendo TOUCHES de Notion…" : connectionState === "offline" ? "Sin conexión con TOUCHES · reintentá" : notionConnected ? "Fuente activa · TOUCHES de Notion" : "TOUCHES no disponible"}</span><button className="primary-button" type="button" onClick={() => setFormOpen(true)} disabled={connectionState === "loading"}>＋ Registrar actividad</button></div>
        </div>
        {storageIssue && <div className="storage-alert" role="alert"><span><strong>Conexión interrumpida</strong>{storageIssue}</span><button type="button" onClick={retryPersistence}>Reintentar</button></div>}

        <section className="metric-grid" aria-label="Indicadores controlables">
          <article className="metric-card score-card">
            <div className="metric-heading"><span>Índice de disciplina</span><span className={`metric-status ${score >= 80 ? "green" : "gold"}`}>{score >= 80 ? "✓ En objetivo" : "△ En riesgo"}</span></div>
            <div className="score-line"><p className="metric-value">{score}%<small> · plan {completed}/{base.planned}</small></p><span className="score-ring" style={{ "--score": `${score * 3.6}deg` } as CSSProperties} aria-label={`${score}% de disciplina`} /></div>
            <p className="metric-note">{demoMode ? "Plan 35% · seguimientos 25% · foco 20% · prioridades de ejemplo 20%" : "Solo datos reales: plan 44% · seguimientos 31% · foco 25%"}</p>
          </article>
          <MetricCard label="Conversaciones útiles" value={conversationValue} total={base.conversations[1]} status={goalStatus(conversationValue, base.conversations[1])} note="Contacto con necesidad y próximo paso" />
          <MetricCard label="Seguimientos completados" value={followupValue} total={base.followups[1]} status={goalStatus(followupValue, base.followups[1])} tone="green" note="Puntualidad disponible al conectar agenda" />
          <MetricCard label={demoMode ? "Bloques de foco" : "Acciones de prospección"} value={focusValue} total={base.focus[1]} status={goalStatus(focusValue, base.focus[1])} tone="gold" note={demoMode ? "Prospección registrada de 30 min o más" : "Touches de tipo P-LIST completados"} />
        </section>

        <section className="work-grid" id="activity-section">
          <article className="content-panel rhythm-panel" aria-labelledby="rhythm-title">
            <div className="panel-title-row"><div><h2 id="rhythm-title">Ritmo de {base.label.toLowerCase()}</h2><p>Actividades comerciales registradas vs planificadas</p></div><div className="chart-legend"><span><i className="real" />Real</span><span><i className="plan" />Plan</span></div></div>
            <div className="bar-chart" style={{ gridTemplateColumns: `repeat(${base.labels.length}, minmax(0, 1fr))` }} role="img" aria-label={`${completed} de ${base.planned} acciones completadas. ${base.labels.map((label, index) => `${label}: real ${actualBars[index]}, plan ${base.plan[index]}`).join("; ")}`}>
              {base.labels.map((label, index) => <div className="bar-group" key={label}><span className="chart-bar real" style={{ height: `${Math.max(2, (actualBars[index] / maximum) * 100)}%` }}><b>{actualBars[index]}</b></span><span className="chart-bar plan" style={{ height: `${Math.max(2, (base.plan[index] / maximum) * 100)}%` }}><b>{base.plan[index]}</b></span><small>{label}</small></div>)}
            </div>
            <div className="chart-footer"><span><strong>{completed} de {base.planned}</strong> actividades</span><span>{completed > base.planned ? `Meta superada por ${completed - base.planned}` : `Brecha: ${base.planned - completed} actividades`}</span></div>
          </article>

          <article className="content-panel priorities-panel">
            {demoMode ? <>
              <div className="panel-title-row"><div><h2>3 prioridades del día · ejemplo</h2><p>Checklist ilustrativo; se reinicia al cambiar de fecha</p></div><span className="good-status">✓ {priorityCount}/3</span></div>
              <div className="priority-list">
                {priorities.map((priority) => <div className="priority-item" key={priority.id}><input aria-label={priority.title} type="checkbox" checked={Boolean(priorityState[priority.id])} onChange={(event) => setPriorityState((current) => ({ ...current, [priority.id]: event.target.checked }))} /><span><strong>{priority.title}</strong><small>{priority.meta}</small></span></div>)}
              </div>
              <div className="focus-callout"><span aria-hidden="true">◎</span><span><strong>Próximo bloque:</strong> prospección 14:00–14:45 · 8 contactos</span></div>
            </> : <>
              <div className="panel-title-row"><div><h2>3 próximas acciones reales</h2><p>Priorizadas por vencimiento desde tus registros locales</p></div><span className="good-status">{Math.min(3, localNextActions.length)}/3</span></div>
              <div className="priority-list">
                {localNextActions.slice(0, 3).map((activity) => { const due = getDueLabel(activity.dueDate, todayKey); return <div className="priority-item" key={activity.id}><span className={`priority-marker ${due.late ? "late" : ""}`} aria-hidden="true">{due.late ? "!" : "→"}</span><span><strong>{activity.nextAction}</strong><small>{activity.contact} · {due.label}</small></span></div>; })}
                {localNextActions.length === 0 && <p className="resolved-state">Registrá una actividad con próxima acción y fecha para crear tu cola real.</p>}
              </div>
              <div className="focus-callout"><span aria-hidden="true">◎</span><span><strong>Regla:</strong> avanzá primero lo vencido y lo que vence hoy.</span></div>
            </>}
          </article>
        </section>

        <section className="content-panel type-analysis-panel" aria-labelledby="type-analysis-title">
          <div className="panel-title-row type-analysis-heading"><div><p className="eyebrow">Desglose de actividad</p><h2 id="type-analysis-title">TOUCHES por TIPO · {template.label.toLowerCase()}</h2><p>Un chart por cada opción select del campo TIPO en Notion · solo actividades realizadas</p></div><span className="type-total"><strong>{totalTouchesInPeriod}</strong> touches{untypedTouchesInPeriod > 0 && <small>{untypedTouchesInPeriod} sin TIPO</small>}</span></div>
          <div className="type-chart-grid">
            {touchTypeCharts.map((chart) => {
              const share = totalTouchesInPeriod ? Math.round((chart.total / totalTouchesInPeriod) * 100) : 0;
              return <article className="type-chart-card" key={chart.key} style={{ "--type-accent": chart.accent } as CSSProperties}>
                <div className="type-card-heading"><span><strong>{chart.label}</strong><small>{chart.detail}</small></span><span className="type-count">{chart.total}</span></div>
                <div className="mini-bar-chart" role="img" aria-label={`${chart.label}: ${chart.total} actividades, ${share}% del total. ${template.labels.map((label, index) => `${label}: ${chart.bars[index]}`).join("; ")}`}>
                  {chart.bars.map((value, index) => <span className="mini-bar-column" key={`${chart.key}-${template.labels[index]}`}><i style={{ height: `${Math.max(4, (value / chart.maximum) * 100)}%` }}><b>{value}</b></i><small>{template.labels[index]}</small></span>)}
                </div>
                <div className="type-card-footer"><span>{share}% del período</span><span className={chart.total ? "active-type" : "empty-type"}>{chart.total ? "Con actividad" : "Sin actividad"}</span></div>
              </article>;
            })}
          </div>
        </section>

        <section className="process-grid" id="funnel-section">
          <article className="content-panel funnel-panel">
            <div className="panel-title-row"><div><h2>Embudo y velocidad · ejemplo</h2><p>Datos de muestra · referencia histórica hipotética por etapa</p></div><div className="segmented-control" role="group" aria-label="Tipo de embudo"><button type="button" aria-pressed={funnelKey === "owners"} onClick={() => setFunnelKey("owners")}>Propietarios</button><button type="button" aria-pressed={funnelKey === "buyers"} onClick={() => setFunnelKey("buyers")}>Compradores</button></div></div>
            <div className="funnel-flow" role="img" aria-label={`Embudo de ${funnel.label}`}>
              {funnel.stages.map((stage, index) => <div className={`funnel-stage ${index === funnel.bottleneckIndex ? "bottleneck" : ""}`} key={stage[0]}><span>{stage[0]}</span><strong>{stage[1]}</strong><small>{stage[2]}</small></div>)}
            </div>
            <p className="bottleneck-note">⌕ {funnel.bottleneck}</p>
          </article>

          <article className="content-panel alert-panel" id="control-section">
            {demoMode ? <>
              <div className="panel-title-row"><div><h2>Autocontrol · ejemplo</h2><p>Así se verán las excepciones derivadas de Notion</p></div><span className="danger-status">! {visibleAlerts.length} ejemplos</span></div>
              <div className="alert-list">
                {visibleAlerts.map((alert) => <div className={`alert-item ${alert.tone}`} key={alert.id}><span className="alert-icon" aria-hidden="true">{alert.icon}</span><span><strong>{alert.title}</strong><small>{alert.detail}</small></span><button type="button" aria-label={`Ocultar ejemplo: ${alert.title}`} onClick={() => { setDismissedAlerts((current) => [...current, alert.id]); showToast("Ejemplo ocultado"); }}>Ocultar</button></div>)}
                {visibleAlerts.length === 0 && <p className="resolved-state">✓ No quedan ejemplos visibles; se restaurarán mañana.</p>}
              </div>
            </> : <>
              <div className="panel-title-row"><div><h2>Autocontrol real</h2><p>Excepciones derivadas de tus próximas acciones compartidas</p></div><span className={overdueLocalActions.length ? "danger-status" : "good-status"}>{overdueLocalActions.length ? `! ${overdueLocalActions.length} vencidas` : "✓ En orden"}</span></div>
              <div className="alert-list">
                {overdueLocalActions.length > 0 && <div className="alert-item danger"><span className="alert-icon" aria-hidden="true">!</span><span><strong>{overdueLocalActions.length} {overdueLocalActions.length === 1 ? "acción vencida" : "acciones vencidas"}</strong><small>Avanzalas o registrá el nuevo próximo paso.</small></span><button type="button" onClick={() => goToSection("portfolio-section")}>Ver</button></div>}
                {todayLocalActions.length > 0 && <div className="alert-item warning"><span className="alert-icon" aria-hidden="true">⌛</span><span><strong>{todayLocalActions.length} {todayLocalActions.length === 1 ? "acción vence" : "acciones vencen"} hoy</strong><small>Reservá un bloque concreto para completarlas.</small></span><button type="button" onClick={() => goToSection("portfolio-section")}>Ver</button></div>}
                {overdueLocalActions.length === 0 && todayLocalActions.length === 0 && <p className="resolved-state">✓ No hay próximas acciones vencidas ni con vencimiento hoy.</p>}
              </div>
            </>}
          </article>
        </section>

        <section className="bottom-grid" id="portfolio-section">
          <article className="content-panel action-panel">
            {demoMode ? <>
              <div className="panel-title-row"><div><h2>Siguientes mejores acciones · ejemplo</h2><p>Modelo de priorización; aún no deriva de Notion</p></div><span className="warning-status">☷ Datos de muestra</span></div>
              <div className="action-list">
                {visibleActions.map((item) => <div className="action-row" key={item.id}><span><strong>{item.who}</strong><small>{item.context}</small></span><span><strong>{item.action}</strong><small>{item.detail}</small></span><span className={`due-label ${item.late ? "late" : ""}`}>{item.due}</span><button type="button" onClick={() => { setCompletedActions((current) => [...current, item.id]); showToast("Ejemplo ocultado"); }}>Ocultar</button></div>)}
                {visibleActions.length === 0 && <p className="resolved-state">✓ No quedan acciones de muestra visibles; se restaurarán mañana.</p>}
              </div>
            </> : <>
              <div className="panel-title-row"><div><h2>Siguientes mejores acciones</h2><p>Último próximo paso por oportunidad, ordenado por vencimiento</p></div><span className={overdueLocalActions.length ? "danger-status" : "good-status"}>{localNextActions.length} pendientes</span></div>
              <div className="action-list">
                {localNextActions.slice(0, 6).map((activity) => { const due = getDueLabel(activity.dueDate, todayKey); return <div className="action-row" key={activity.id}><span><strong>{activity.contact}</strong><small>{activity.type} · {activity.result}</small></span><span><strong>{activity.nextAction}</strong><small>Definida {new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(activity.createdAt))}</small></span><span className={`due-label ${due.late ? "late" : ""}`}>{due.label}</span><button type="button" onClick={() => { setForm({ ...emptyForm, type: "Seguimiento", contact: activity.contact }); setFormOpen(true); }}>Registrar avance</button></div>; })}
                {localNextActions.length === 0 && <p className="resolved-state">Todavía no hay próximas acciones locales. Registrá una actividad para comenzar.</p>}
              </div>
            </>}
          </article>

          <article className="content-panel recent-panel">
            <div className="panel-title-row"><div><h2>Actividad TOUCHES</h2><p>Registros leídos directamente desde tu base de Notion</p></div><div className="inline-actions"><button className="text-button" type="button" onClick={exportLocalData} disabled={activities.length === 0}>Exportar</button><button className="text-button" type="button" onClick={() => setFormOpen(true)}>Añadir</button></div></div>
            <div className="activity-list">
              {recentActivities.map((activity) => <div className="activity-row" key={activity.id}><span className="activity-time">{formatTime(activity.createdAt)}</span><span><strong>{activity.type} · {activity.contact}</strong><small>{activity.status ?? "Realizada"} · {activity.result}{activity.duration > 0 ? ` · ${activity.duration} min` : ""}{activity.priority ? ` · Prioridad ${activity.priority}` : ""}</small>{activity.nextAction && activity.dueDate && <small>Próximo: {activity.nextAction} · {activity.dueDate}</small>}</span><em>{activity.id.startsWith("demo-") ? "Ejemplo" : "TOUCHES"}</em>{activity.notionUrl && <a className="delete-activity" href={activity.notionUrl} target="_blank" rel="noreferrer">Abrir</a>}</div>)}
              {recentActivities.length === 0 && <p className="resolved-state">No hay registros disponibles en TOUCHES.</p>}
            </div>
          </article>
        </section>

        <section className="control-grid">
          <article className="content-panel consistency-panel">
            <div className="panel-title-row"><div><h2>Constancia · ejemplo de 4 semanas</h2><p>Patrón ilustrativo hasta conectar el historial real</p></div><span className="warning-status">Datos de muestra</span></div>
            <div className="heatmap" role="img" aria-label={`Mapa de constancia de muestra. ${consistency.map((week, index) => `Semana ${index + 1}: ${week.join(", ")}%`).join("; ")}`}><span /><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span>{consistency.flatMap((week, weekIndex) => [<span className="week-label" key={`w-${weekIndex}`}>S{weekIndex + 1}</span>, ...week.map((value, dayIndex) => <span className={`heat-cell ${value >= 80 ? "high" : value >= 65 ? "medium" : "low"}`} key={`${weekIndex}-${dayIndex}`} title={`${value}%`} />)])}</div>
            <div className="heat-legend"><span><i className="high" />≥80%</span><span><i className="medium" />65–79%</span><span><i className="low" />&lt;65%</span></div>
          </article>

          <article className="content-panel formula-panel">
            <div className="panel-title-row"><div><h2>Índice de disciplina</h2><p>Solo mide conductas bajo tu control</p></div><strong className="formula-score">{score}%</strong></div>
            {demoMode ? <>
              <div className="formula-row"><span>Plan de actividades</span><strong>{Math.round(planRate * 35)}/35</strong></div>
              <div className="formula-row"><span>Seguimientos completados</span><strong>{Math.round(followRate * 25)}/25</strong></div>
              <div className="formula-row"><span>Bloques de foco</span><strong>{Math.round(focusRate * 20)}/20</strong></div>
              <div className="formula-row"><span>Prioridades de ejemplo</span><strong>{Math.round(priorityRate * 20)}/20</strong></div>
            </> : <>
              <div className="formula-row"><span>Plan de actividades</span><strong>{Math.round(planRate * 44)}/44</strong></div>
              <div className="formula-row"><span>Seguimientos completados</span><strong>{Math.round(followRate * 31)}/31</strong></div>
              <div className="formula-row"><span>Acciones de prospección</span><strong>{Math.round(focusRate * 25)}/25</strong></div>
            </>}
            <p className="formula-note">{demoMode ? "La vista demo incluye el checklist ilustrativo. Cambiá a modo real para excluir todos los datos de ejemplo." : "El modo real excluye prioridades y cualquier otro dato de muestra. Cierres y comisiones tampoco alteran el índice."}</p>
          </article>
        </section>

        <section className="results-panel" id="results-section">
          <div className="results-header"><div><h2>Resultados comerciales · snapshot</h2><p>Fuente: captura suministrada del 17/08/2026 · sin sincronización.</p></div><span>Acumulado 2026 · USD</span></div>
          <div className="results-grid"><div><span>Cartera activa</span><strong>10</strong><small>8 venta · 2 alquiler</small></div><div><span>Valor autorizado en venta</span><strong>USD 2,26 M</strong><small>Sin mezclar alquileres</small></div><div><span>Reservas en curso</span><strong>2 · USD 112,3 k</strong><small>Operaciones activas</small></div><div><span>Cierres realizados</span><strong>2 · USD 246,5 k</strong><small>Volumen cerrado</small></div></div>
        </section>

        <footer className="dashboard-footer"><span><strong>Jesús Martín</strong> · AGENTE INMOBILIARIO · <a href="tel:1136587881">11-36587881</a></span><span>Principio: cada dato debe conducir a una acción.</span></footer>
      </section>

      {formOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) { setFormOpen(false); setForm(emptyForm); } }}><section className="activity-modal" role="dialog" aria-modal="true" aria-labelledby="activity-modal-title" aria-describedby="activity-storage-note"><div className="modal-header"><div><p className="eyebrow">Registro operativo</p><h2 id="activity-modal-title">Nueva actividad</h2></div><button type="button" aria-label="Cerrar" onClick={() => { setFormOpen(false); setForm(emptyForm); }}>×</button></div><p className="storage-note" id="activity-storage-note">La actividad se crea directamente en la base TOUCHES de Notion y queda disponible desde cualquier equipo.</p><form onSubmit={submitActivity}><label>Tipo<select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as ActivityType }))}>{(["Prospección", "Llamada", "Seguimiento", "Reunión", "Tasación", "Visita", "Oferta", "Captación"] as ActivityType[]).map((type) => <option key={type}>{type}</option>)}</select></label><label>Contacto u oportunidad<input ref={firstFieldRef} required value={form.contact} onChange={(event) => setForm((current) => ({ ...current, contact: event.target.value }))} placeholder="Ej.: Laura · Núñez" /></label><label>Resultado<select value={form.result} onChange={(event) => setForm((current) => ({ ...current, result: event.target.value as ActivityResult }))}>{(["Sin respuesta", "Conversación útil", "Reunión acordada", "Avance", "Rechazo"] as ActivityResult[]).map((result) => <option key={result}>{result}</option>)}</select></label><label>Duración (min)<input required min="1" max="480" type="number" value={form.duration} onChange={(event) => setForm((current) => ({ ...current, duration: event.target.value }))} /></label><label className="form-wide">Próxima acción<input required value={form.nextAction} onChange={(event) => setForm((current) => ({ ...current, nextAction: event.target.value }))} placeholder="La acción concreta que sigue" /></label><label className="form-wide">Fecha de próxima acción<input required type="date" value={form.dueDate} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} /></label><div className="form-actions"><button className="secondary-button" type="button" onClick={() => { setFormOpen(false); setForm(emptyForm); }}>Cancelar</button><button className="primary-button" type="submit">Guardar en TOUCHES</button></div></form></section></div>}
      {toast && <div className={`toast ${toastTone}`} role={toastTone === "error" ? "alert" : "status"}>{toastTone === "error" ? "!" : "✓"} {toast}</div>}
    </main>
  );
}

import express from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  initDb,
  db,
  type CareLevelRow,
  type GoalRow,
  type IndicatorReadingRow,
  type IndicatorRow,
  type ScheduledAuditRow,
  type StandardRow,
  type StandardCriterionRow,
  type StandardFindingRow,
  type SurveyRow,
  type SurveyResultRow,
} from "./db";
import {
  findUserByUsername,
  hashPassword,
  loginBodySchema,
  registerBodySchema,
  signToken,
  validateMinisterioCode,
  verifyPassword,
} from "./auth";
import { authRequired, requireRole, type AuthedRequest } from "./middleware";

initDb();

// Seed: admin/admin si no existe ning?n usuario
const usersCount = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
if (usersCount.c === 0) {
  db.prepare(
    `INSERT INTO users (id, username, password_hash, role, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(randomUUID(), "admin", hashPassword("admin"), "admin", new Date().toISOString());
  // eslint-disable-next-line no-console
  console.log("Seed creado: usuario admin / contrase?a admin");
}

function normalizeEvaluatorLabel(raw: unknown): string {
  if (raw == null) return "";
  return String(raw).trim().slice(0, 200);
}

function standardFindingsHasEvaluatorLabel(): boolean {
  const cols = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  return cols.some((c) => c.name === "evaluator_label");
}

function standardFindingsHasSessionKey(): boolean {
  const cols = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  return cols.some((c) => c.name === "session_key");
}

function normalizeSessionKey(raw: unknown): string {
  const s = raw == null ? "" : String(raw).trim();
  return s.length > 0 ? s.slice(0, 80) : "default";
}

function surveyInstancesHasEvaluatorLabel(): boolean {
  const cols = db.prepare("PRAGMA table_info(survey_instances)").all() as { name: string }[];
  return cols.some((c) => c.name === "evaluator_label");
}

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/auth/login", (req, res) => {
  const parsed = loginBodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });

  const user = findUserByUsername(parsed.data.username);
  if (!user) return res.status(401).json({ error: "Credenciales inv?lidas" });
  if (!verifyPassword(parsed.data.password, user.password_hash))
    return res.status(401).json({ error: "Credenciales inv?lidas" });

  const token = signToken({ sub: user.id, username: user.username, role: user.role });
  return res.json({ token, user: { id: user.id, username: user.username, role: user.role } });
});

// Registro restringido: solo con c?digo del ministerio
app.post("/auth/register", (req, res) => {
  const parsed = registerBodySchema.safeParse(req.body);
  if (!parsed.success) {
    const msg = parsed.error.errors.map((e) => e.message).join("; ") || "Datos inv?lidos";
    return res.status(400).json({ error: msg });
  }

  if (!validateMinisterioCode(parsed.data.ministry_code)) {
    return res.status(403).json({ error: "C?digo de ministerio inv?lido. Solo personal autorizado puede registrarse." });
  }

  const existing = findUserByUsername(parsed.data.username);
  if (existing) return res.status(400).json({ error: "Ese usuario ya existe. Elige otro." });

  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, username, password_hash, role, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, parsed.data.username, hashPassword(parsed.data.password), parsed.data.role, now);

  const token = signToken({
    sub: id,
    username: parsed.data.username,
    role: parsed.data.role,
  });
  return res.status(201).json({
    token,
    user: { id, username: parsed.data.username, role: parsed.data.role },
  });
});

app.get("/me", authRequired, (req: AuthedRequest, res) => {
  return res.json({ user: req.user });
});

// Care levels (niveles de atenci?n)
app.get("/care-levels", authRequired, (_req, res) => {
  const rows = db
    .prepare("SELECT id, name, code, created_at FROM care_levels ORDER BY code")
    .all() as CareLevelRow[];
  return res.json({ items: rows });
});

// Indicators
const indicatorCreateSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  unit: z.string().optional().nullable(),
  target: z.number().optional().nullable(),
  active: z.boolean().optional(),
  category: z
    .enum(["infecciones_respiratorias", "dengue", "inmunizacion", "satisfaccion", "otro"])
    .optional()
    .nullable(),
  care_level_id: z.string().uuid().optional().nullable(),
});

app.get("/indicators", authRequired, (req, res) => {
  const category = req.query.category as string | undefined;
  const careLevelId = req.query.care_level_id as string | undefined;
  let sql = `SELECT id, name, description, unit, target, active, category, care_level_id, created_at
             FROM indicators WHERE 1=1`;
  const params: (string | number)[] = [];
  if (category) {
    sql += " AND category = ?";
    params.push(category);
  }
  if (careLevelId) {
    sql += " AND (care_level_id = ? OR care_level_id IS NULL)";
    params.push(careLevelId);
  }
  sql += " ORDER BY created_at DESC";
  const rows = db.prepare(sql).all(...params) as IndicatorRow[];
  return res.json({ items: rows.map((r) => ({ ...r, active: r.active === 1 })) });
});

app.post("/indicators", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = indicatorCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO indicators (id, name, description, unit, target, active, category, care_level_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.data.name,
    parsed.data.description ?? null,
    parsed.data.unit ?? null,
    parsed.data.target ?? null,
    parsed.data.active === false ? 0 : 1,
    parsed.data.category ?? null,
    parsed.data.care_level_id ?? null,
    now
  );
  return res.status(201).json({ id });
});

app.put("/indicators/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = indicatorCreateSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const { id } = req.params;
  const existing = db.prepare("SELECT id FROM indicators WHERE id = ?").get(id) as
    | { id: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: "No encontrado" });

  const patch = parsed.data;
  db.prepare(
    `UPDATE indicators
     SET name = COALESCE(?, name),
         description = COALESCE(?, description),
         unit = COALESCE(?, unit),
         target = COALESCE(?, target),
         active = COALESCE(?, active),
         category = COALESCE(?, category),
         care_level_id = COALESCE(?, care_level_id)
     WHERE id = ?`
  ).run(
    patch.name ?? null,
    patch.description ?? null,
    patch.unit ?? null,
    patch.target ?? null,
    typeof patch.active === "boolean" ? (patch.active ? 1 : 0) : null,
    patch.category ?? null,
    patch.care_level_id ?? null,
    id
  );
  return res.json({ ok: true });
});

app.delete("/indicators/:id", authRequired, requireRole(["admin"]), (req, res) => {
  const { id } = req.params;
  db.prepare("DELETE FROM indicators WHERE id = ?").run(id);
  db.prepare("DELETE FROM indicator_readings WHERE indicator_id = ?").run(id);
  db.prepare("DELETE FROM goals WHERE indicator_id = ?").run(id);
  return res.json({ ok: true });
});

// Indicator readings (lecturas para monitoreo en tiempo real)
const readingSchema = z.object({
  indicator_id: z.string().uuid(),
  care_level_id: z.string().uuid().optional().nullable(),
  value: z.number(),
  period_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

app.get("/indicators/:id/readings", authRequired, (req, res) => {
  const { id } = req.params;
  const limit = Math.min(Number(req.query.limit) || 24, 120);
  const rows = db
    .prepare(
      `SELECT id, indicator_id, care_level_id, value, period_date, created_at
       FROM indicator_readings WHERE indicator_id = ? ORDER BY period_date DESC LIMIT ?`
    )
    .all(id, limit) as IndicatorReadingRow[];
  return res.json({ items: rows });
});

app.post("/readings", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = readingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO indicator_readings (id, indicator_id, care_level_id, value, period_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.data.indicator_id,
    parsed.data.care_level_id ?? null,
    parsed.data.value,
    parsed.data.period_date,
    now
  );
  return res.status(201).json({ id });
});

// Goals and alerts (metas y alertas tempranas)
const goalSchema = z.object({
  indicator_id: z.string().uuid(),
  care_level_id: z.string().uuid().optional().nullable(),
  target_value: z.number(),
  alert_below: z.number().optional().nullable(),
  alert_above: z.number().optional().nullable(),
  year: z.number().int().min(2020).max(2040),
});

app.get("/goals", authRequired, (req, res) => {
  const indicatorId = req.query.indicator_id as string | undefined;
  const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();
  let sql = "SELECT * FROM goals WHERE year = ?";
  const params: (string | number)[] = [year];
  if (indicatorId) {
    sql += " AND indicator_id = ?";
    params.push(indicatorId);
  }
  sql += " ORDER BY created_at DESC";
  const rows = db.prepare(sql).all(...params) as GoalRow[];
  return res.json({ items: rows });
});

app.post("/goals", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = goalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO goals (id, indicator_id, care_level_id, target_value, alert_below, alert_above, year, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.data.indicator_id,
    parsed.data.care_level_id ?? null,
    parsed.data.target_value,
    parsed.data.alert_below ?? null,
    parsed.data.alert_above ?? null,
    parsed.data.year,
    now
  );
  return res.status(201).json({ id });
});

app.put("/goals/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = goalSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const { id } = req.params;
  const existing = db.prepare("SELECT id FROM goals WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "No encontrado" });
  const patch = parsed.data;
  db.prepare(
    `UPDATE goals SET
       target_value = COALESCE(?, target_value),
       alert_below = COALESCE(?, alert_below),
       alert_above = COALESCE(?, alert_above),
       year = COALESCE(?, year)
     WHERE id = ?`
  ).run(
    patch.target_value ?? null,
    patch.alert_below ?? null,
    patch.alert_above ?? null,
    patch.year ?? null,
    id
  );
  return res.json({ ok: true });
});

app.delete("/goals/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  db.prepare("DELETE FROM goals WHERE id = ?").run(req.params.id);
  return res.json({ ok: true });
});

// Scheduled audits (programaci?n de auditor?as / supervisi?n)
const auditSchema = z.object({
  title: z.string().min(1),
  care_level_id: z.string().uuid().optional().nullable(),
  scheduled_at: z.string().min(1),
  status: z.enum(["programada", "realizada", "cancelada"]).default("programada"),
  type: z
    .enum(["auditoria", "supervision", "visita", "medicion", "seguimiento"])
    .default("visita"),
});

app.get("/scheduled-audits", authRequired, (req, res) => {
  const from = (req.query.from as string) || new Date().toISOString().slice(0, 10);
  const to = (req.query.to as string) || "";
  let sql = `SELECT id, title, care_level_id, scheduled_at, status, type, created_at
             FROM scheduled_audits WHERE date(scheduled_at) >= date(?)`;
  const params: string[] = [from];
  if (to) {
    sql += " AND date(scheduled_at) <= date(?)";
    params.push(to);
  }
  sql += " ORDER BY scheduled_at ASC";
  const rows = db.prepare(sql).all(...params) as ScheduledAuditRow[];
  return res.json({ items: rows });
});

app.post("/scheduled-audits", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = auditSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO scheduled_audits (id, title, care_level_id, scheduled_at, status, type, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.data.title,
    parsed.data.care_level_id ?? null,
    parsed.data.scheduled_at,
    parsed.data.status,
    parsed.data.type,
    now
  );
  const notifId = randomUUID();
  const scheduledDate = new Date(parsed.data.scheduled_at).toLocaleDateString("es", { dateStyle: "short" });
  db.prepare(
    "INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)"
  ).run(notifId, "Nueva actividad programada", `${parsed.data.title} — ${scheduledDate}`, "info", "/programacion", now);
  return res.status(201).json({ id });
});

app.put("/scheduled-audits/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = auditSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const { id } = req.params;
  const existingRow = db.prepare("SELECT title FROM scheduled_audits WHERE id = ?").get(id) as { title: string } | undefined;
  if (!existingRow) return res.status(404).json({ error: "No encontrado" });
  const patch = parsed.data;
  db.prepare(
    `UPDATE scheduled_audits SET
       title = COALESCE(?, title),
       care_level_id = COALESCE(?, care_level_id),
       scheduled_at = COALESCE(?, scheduled_at),
       status = COALESCE(?, status),
       type = COALESCE(?, type)
     WHERE id = ?`
  ).run(
    patch.title ?? null,
    patch.care_level_id ?? null,
    patch.scheduled_at ?? null,
    patch.status ?? null,
    patch.type ?? null,
    id
  );
  if (patch.status === "realizada" && existingRow) {
    const notifId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)"
    ).run(notifId, "Actividad completada", existingRow.title, "success", "/programacion", now);
  }
  return res.json({ ok: true });
});

app.delete("/scheduled-audits/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  db.prepare("DELETE FROM scheduled_audits WHERE id = ?").run(req.params.id);
  return res.json({ ok: true });
});

// Notificaciones persistentes (no se pierden al cerrar o reiniciar)
type NotificationRow = { id: string; title: string; message: string | null; type: string; link: string | null; read: number; created_at: string };
app.get("/notifications", authRequired, (req, res) => {
  const unreadOnly = req.query.unread_only === "1";
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const sql = unreadOnly
    ? "SELECT id, title, message, type, link, read, created_at FROM notifications WHERE read = 0 ORDER BY created_at DESC LIMIT ?"
    : "SELECT id, title, message, type, link, read, created_at FROM notifications ORDER BY created_at DESC LIMIT ?";
  const rows = db.prepare(sql).all(limit) as NotificationRow[];
  const items = rows.map((r) => ({
    id: r.id,
    title: r.title,
    message: r.message,
    type: r.type,
    link: r.link,
    read: r.read === 1,
    created_at: r.created_at,
  }));
  return res.json({ items });
});
app.post("/notifications", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const body = req.body as { title: string; message?: string; type?: string; link?: string };
  if (!body.title || typeof body.title !== "string") return res.status(400).json({ error: "title requerido" });
  const id = randomUUID();
  const now = new Date().toISOString();
  const type = ["info", "success", "warning"].includes(body.type ?? "") ? body.type : "info";
  db.prepare(
    "INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)"
  ).run(id, body.title, body.message ?? null, type, body.link ?? null, now);
  return res.status(201).json({ id, created_at: now });
});
app.patch("/notifications/:id/read", authRequired, (req, res) => {
  const r = db.prepare("UPDATE notifications SET read = 1 WHERE id = ?").run(req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: "No encontrada" });
  return res.json({ ok: true });
});
app.post("/notifications/read-all", authRequired, (req, res) => {
  db.prepare("UPDATE notifications SET read = 1 WHERE read = 0").run();
  return res.json({ ok: true });
});

function pushNotification(title: string, message: string | null, type: "info" | "success" | "warning", link: string | null) {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)"
  ).run(id, title, message ?? null, type, link ?? null, now);
}

// Dashboard: summary + alerts (for real-time monitoring)
app.get("/dashboard/summary", authRequired, (_req, res) => {
  const indicators = db.prepare("SELECT COUNT(*) as c FROM indicators WHERE active = 1").get() as { c: number };
  const standardsCount = db.prepare("SELECT COUNT(*) as c FROM standards").get() as { c: number };
  const surveysCount = db.prepare("SELECT COUNT(*) as c FROM surveys").get() as { c: number };
  const auditsProgramadas = db
    .prepare("SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada' AND date(scheduled_at) >= date('now')")
    .get() as { c: number };
  const auditsTodayRows = db
    .prepare(
      `SELECT id, title, care_level_id, scheduled_at, status, type FROM scheduled_audits
       WHERE status = 'programada' AND date(scheduled_at) = date('now') ORDER BY scheduled_at ASC`
    )
    .all() as ScheduledAuditRow[];
  const audits_today = auditsTodayRows.map((r) => ({
    id: r.id,
    title: r.title,
    care_level_id: r.care_level_id,
    scheduled_at: r.scheduled_at,
    status: r.status,
    type: r.type,
  }));
  const year = new Date().getFullYear();
  const goalsRows = db.prepare("SELECT * FROM goals WHERE year = ?").all(year) as GoalRow[];
  const readingsLatest = db
    .prepare(
      `SELECT r.indicator_id, r.care_level_id, r.value, r.period_date
       FROM indicator_readings r
       INNER JOIN (SELECT indicator_id, care_level_id, MAX(period_date) as md
                  FROM indicator_readings GROUP BY indicator_id, care_level_id) t
       ON r.indicator_id = t.indicator_id AND (r.care_level_id IS NULL AND t.care_level_id IS NULL OR r.care_level_id = t.care_level_id)
       AND r.period_date = t.md`
    )
    .all() as { indicator_id: string; care_level_id: string | null; value: number; period_date: string }[];
  const key = (i: string, c: string | null) => `${i}:${c ?? "nacional"}`;
  const valueByIndicator = new Map(
    readingsLatest.map((r) => [key(r.indicator_id, r.care_level_id), { value: r.value, period_date: r.period_date }])
  );
  const alerts: { indicator_id: string; goal_id: string; message: string }[] = [];
  for (const g of goalsRows) {
    const cur = valueByIndicator.get(key(g.indicator_id, g.care_level_id));
    if (cur == null) continue;
    if (g.alert_below != null && cur.value < g.alert_below) {
      alerts.push({
        indicator_id: g.indicator_id,
        goal_id: g.id,
        message: `Valor ${cur.value} por debajo del umbral ${g.alert_below}`,
      });
    }
    if (g.alert_above != null && cur.value > g.alert_above) {
      alerts.push({
        indicator_id: g.indicator_id,
        goal_id: g.id,
        message: `Valor ${cur.value} por encima del umbral ${g.alert_above}`,
      });
    }
  }
  return res.json({
    indicators_active: indicators.c,
    standards_count: standardsCount.c,
    surveys_count: surveysCount.c,
    audits_scheduled: auditsProgramadas.c,
    audits_today,
    alerts,
    alerts_count: alerts.length,
  });
});

// Standards (est?ndares)
const standardSchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1),
  description: z.string().optional().nullable(),
});

app.get("/standards", authRequired, (_req, res) => {
  const rows = db.prepare("SELECT id, name, code, description, created_at FROM standards ORDER BY COALESCE(sort_order, 999), code").all() as StandardRow[];
  return res.json({ items: rows });
});

app.post("/standards", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = standardSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO standards (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, parsed.data.name, parsed.data.code, parsed.data.description ?? null, now);
  pushNotification("Nuevo estándar creado", parsed.data.name, "info", "/estandares");
  return res.status(201).json({ id });
});

app.put("/standards/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = standardSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const { id } = req.params;
  const existing = db.prepare("SELECT id FROM standards WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "No encontrado" });
  const p = parsed.data;
  db.prepare("UPDATE standards SET name = COALESCE(?, name), code = COALESCE(?, code), description = COALESCE(?, description) WHERE id = ?")
    .run(p.name ?? null, p.code ?? null, p.description ?? null, id);
  return res.json({ ok: true });
});

app.delete("/standards/:id", authRequired, requireRole(["admin"]), (req, res) => {
  const { id } = req.params;
  db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(id);
  db.prepare("DELETE FROM standards WHERE id = ?").run(id);
  return res.json({ ok: true });
});

// Standard criteria (criterios por est?ndar)
const criterionSchema = z.object({
  standard_id: z.string().uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
  description: z.string().optional().nullable(),
  medio_verificacion: z.string().optional().nullable(),
  sort_order: z.number().int().optional(),
});

app.get("/standards/:id/criteria", authRequired, (req, res) => {
  const { id } = req.params;
  const rows = db.prepare("SELECT id, standard_id, name, code, description, medio_verificacion, sort_order, created_at FROM standard_criteria WHERE standard_id = ? ORDER BY sort_order, code")
    .all(id) as StandardCriterionRow[];
  return res.json({ items: rows });
});

app.post("/standards/:id/criteria", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = criterionSchema.safeParse({ ...req.body, standard_id: req.params.id });
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  const order = parsed.data.sort_order ?? 0;
  db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, req.params.id, parsed.data.name, parsed.data.code, parsed.data.description ?? null, parsed.data.medio_verificacion ?? null, order, now);
  const std = db.prepare("SELECT name FROM standards WHERE id = ?").get(req.params.id) as { name: string } | undefined;
  pushNotification("Nuevo criterio en estándar", `${parsed.data.name} · ${std?.name ?? ""}`, "info", "/estandares");
  return res.status(201).json({ id });
});

app.put("/standards/:standardId/criteria/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = criterionSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const { id } = req.params;
  const existing = db.prepare("SELECT id FROM standard_criteria WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "No encontrado" });
  const p = parsed.data;
  db.prepare("UPDATE standard_criteria SET name = COALESCE(?, name), code = COALESCE(?, code), description = COALESCE(?, description), medio_verificacion = COALESCE(?, medio_verificacion), sort_order = COALESCE(?, sort_order) WHERE id = ?")
    .run(p.name ?? null, p.code ?? null, p.description ?? null, p.medio_verificacion ?? null, p.sort_order ?? null, id);
  return res.json({ ok: true });
});

app.delete("/standards/:standardId/criteria/:id", authRequired, requireRole(["admin"]), (req, res) => {
  db.prepare("DELETE FROM standard_criteria WHERE id = ?").run(req.params.id);
  return res.json({ ok: true });
});

// Hallazgos (findings) por criterio - calificación con 3 observaciones como Excel
const standardFindingSchema = z.object({
  criterion_id: z.string().uuid(),
  evaluation_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  care_level_id: z.union([z.string().uuid(), z.literal("")]).optional().nullable(),
  /** Nombre(s) de quien(es) realiza(n) la medición; distingue visitas misma fecha/centro */
  evaluator_label: z.string().max(200).optional().nullable(),
  cumple: z.union([z.literal(0), z.literal(1)]).optional(),
  cumple_1: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional().nullable(),
  cumple_2: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional().nullable(),
  cumple_3: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional().nullable(),
  observacion_1: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional().nullable(),
  observacion_2: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional().nullable(),
  observacion_3: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional().nullable(),
  observation: z.string().optional().nullable(),
  /** Espacio medición/seguimiento (misma visita). Por defecto "default". */
  session_key: z.string().max(80).optional().nullable(),
});

app.post("/standard-findings", authRequired, requireRole(["admin", "calidad"]), (req: AuthedRequest, res) => {
  try {
    const parsed = standardFindingSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
    const {
      criterion_id,
      evaluation_date,
      care_level_id,
      evaluator_label: evalLabelRaw,
      cumple,
      cumple_1,
      cumple_2,
      cumple_3,
      observacion_1: obs1In,
      observacion_2: obs2In,
      observacion_3: obs3In,
      observation,
      session_key: sessionKeyRaw,
    } = parsed.data;
    const hasSk = standardFindingsHasSessionKey();
    const sessionKey = hasSk ? normalizeSessionKey(sessionKeyRaw) : "default";
    const c1 = cumple_1 ?? cumple ?? null;
    const c2 = cumple_2 ?? null;
    const c3 = cumple_3 ?? null;
    // `cumple` legado mantiene compatibilidad (solo 0/1). El valor 2 = "No aplica" no entra al cálculo legado.
    const slotsLegacy = [c1, c2, c3, obs1In ?? null, obs2In ?? null, obs3In ?? null];
    const firstBinary = slotsLegacy.find((v) => v === 0 || v === 1);
    const legacyCumple = (firstBinary ?? (cumple === 1 ? 1 : 0)) as 0 | 1;
    const careLevel = care_level_id && care_level_id !== "" ? care_level_id : "";
    const hasEv = standardFindingsHasEvaluatorLabel();
    const evalLabel = hasEv ? normalizeEvaluatorLabel(evalLabelRaw) : "";
    const criterion = db.prepare("SELECT id, standard_id FROM standard_criteria WHERE id = ?").get(criterion_id) as
      | { id: string; standard_id: string }
      | undefined;
    if (!criterion) return res.status(404).json({ error: "Criterio no encontrado" });
    const now = new Date().toISOString();
    const userId = req.user?.id ?? null;

    const hasCareLevel = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
    const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");

    const skSql = hasSk ? " AND session_key = ?" : "";
    let existing: { id: string } | undefined;
    if (careLevelExists) {
      if (careLevel) {
        existing = hasEv
          ? (db
              .prepare(
                "SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?" +
                  skSql
              )
              .get(
                ...(hasSk
                  ? [criterion_id, evaluation_date, careLevel, evalLabel, sessionKey]
                  : [criterion_id, evaluation_date, careLevel, evalLabel])
              ) as { id: string } | undefined)
          : (db
              .prepare(
                "SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND care_level_id = ?" + skSql
              )
              .get(
                ...(hasSk ? [criterion_id, evaluation_date, careLevel, sessionKey] : [criterion_id, evaluation_date, careLevel])
              ) as { id: string } | undefined);
      } else {
        existing = hasEv
          ? (db
              .prepare(
                "SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?" +
                  skSql
              )
              .get(
                ...(hasSk ? [criterion_id, evaluation_date, evalLabel, sessionKey] : [criterion_id, evaluation_date, evalLabel])
              ) as { id: string } | undefined)
          : (db
              .prepare(
                "SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')" +
                  skSql
              )
              .get(
                ...(hasSk ? [criterion_id, evaluation_date, sessionKey] : [criterion_id, evaluation_date])
              ) as { id: string } | undefined);
      }
    } else {
      existing = hasEv
        ? (db
            .prepare(
              "SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND IFNULL(evaluator_label,'') = ?" + skSql
            )
            .get(
              ...(hasSk ? [criterion_id, evaluation_date, evalLabel, sessionKey] : [criterion_id, evaluation_date, evalLabel])
            ) as { id: string } | undefined)
        : (db
            .prepare("SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ?" + skSql)
            .get(
              ...(hasSk ? [criterion_id, evaluation_date, sessionKey] : [criterion_id, evaluation_date])
            ) as { id: string } | undefined);
    }

    const sfCols = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
    const hasCumple123 = sfCols.some((c) => c.name === "cumple_1");
    const hasObs123 = sfCols.some((c) => c.name === "observacion_1");

    let o1: number | null = obs1In ?? null;
    let o2: number | null = obs2In ?? null;
    let o3: number | null = obs3In ?? null;
    if (existing && hasObs123) {
      const prev = db.prepare("SELECT observacion_1, observacion_2, observacion_3 FROM standard_findings WHERE id = ?").get(existing.id) as {
        observacion_1: number | null;
        observacion_2: number | null;
        observacion_3: number | null;
      };
      if (obs1In === undefined) o1 = prev.observacion_1;
      if (obs2In === undefined) o2 = prev.observacion_2;
      if (obs3In === undefined) o3 = prev.observacion_3;
    }

    if (existing) {
      if (hasCumple123 && hasObs123) {
        db.prepare(
          "UPDATE standard_findings SET cumple = ?, cumple_1 = ?, cumple_2 = ?, cumple_3 = ?, observacion_1 = ?, observacion_2 = ?, observacion_3 = ?, observation = ? WHERE id = ?"
        ).run(legacyCumple, c1, c2, c3, o1, o2, o3, observation ?? null, existing.id);
      } else if (hasCumple123) {
        db.prepare("UPDATE standard_findings SET cumple = ?, cumple_1 = ?, cumple_2 = ?, cumple_3 = ?, observation = ? WHERE id = ?").run(
          legacyCumple, c1, c2, c3, observation ?? null, existing.id
        );
      } else {
        db.prepare("UPDATE standard_findings SET cumple = ?, observation = ? WHERE id = ?").run(
          legacyCumple, observation ?? null, existing.id
        );
      }
      return res.json({ id: existing.id, updated: true });
    }

    const id = randomUUID();
    const o1Ins = obs1In ?? null;
    const o2Ins = obs2In ?? null;
    const o3Ins = obs3In ?? null;
    const evIns = hasEv ? evalLabel : null;
    if (careLevelExists) {
      if (hasEv) {
        if (hasCumple123 && hasObs123) {
          if (hasSk) {
            db.prepare(
              "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, session_key, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            ).run(
              id,
              criterion_id,
              evaluation_date,
              careLevel || null,
              evIns,
              sessionKey,
              legacyCumple,
              c1,
              c2,
              c3,
              o1Ins,
              o2Ins,
              o3Ins,
              observation ?? null,
              userId,
              now
            );
          } else {
            db.prepare(
              "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            ).run(
              id,
              criterion_id,
              evaluation_date,
              careLevel || null,
              evIns,
              legacyCumple,
              c1,
              c2,
              c3,
              o1Ins,
              o2Ins,
              o3Ins,
              observation ?? null,
              userId,
              now
            );
          }
        } else if (hasCumple123) {
          if (hasSk) {
            db.prepare(
              "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, session_key, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            ).run(
              id,
              criterion_id,
              evaluation_date,
              careLevel || null,
              evIns,
              sessionKey,
              legacyCumple,
              c1,
              c2,
              c3,
              observation ?? null,
              userId,
              now
            );
          } else {
            db.prepare(
              "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            ).run(id, criterion_id, evaluation_date, careLevel || null, evIns, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
          }
        } else if (hasSk) {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, session_key, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, careLevel || null, evIns, sessionKey, legacyCumple, observation ?? null, userId, now);
        } else {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, careLevel || null, evIns, legacyCumple, observation ?? null, userId, now);
        }
      } else if (hasCumple123 && hasObs123) {
        if (hasSk) {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, session_key, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(
            id,
            criterion_id,
            evaluation_date,
            careLevel || null,
            sessionKey,
            legacyCumple,
            c1,
            c2,
            c3,
            o1Ins,
            o2Ins,
            o3Ins,
            observation ?? null,
            userId,
            now
          );
        } else {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(
            id,
            criterion_id,
            evaluation_date,
            careLevel || null,
            legacyCumple,
            c1,
            c2,
            c3,
            o1Ins,
            o2Ins,
            o3Ins,
            observation ?? null,
            userId,
            now
          );
        }
      } else if (hasCumple123) {
        if (hasSk) {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, session_key, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(
            id,
            criterion_id,
            evaluation_date,
            careLevel || null,
            sessionKey,
            legacyCumple,
            c1,
            c2,
            c3,
            observation ?? null,
            userId,
            now
          );
        } else {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, careLevel || null, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
        }
      } else if (hasSk) {
        db.prepare(
          "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, session_key, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).run(id, criterion_id, evaluation_date, careLevel || null, sessionKey, legacyCumple, observation ?? null, userId, now);
      } else {
        db.prepare(
          "INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        ).run(id, criterion_id, evaluation_date, careLevel || null, legacyCumple, observation ?? null, userId, now);
      }
    } else if (hasEv) {
      if (hasCumple123 && hasObs123) {
        if (hasSk) {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, session_key, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(
            id,
            criterion_id,
            evaluation_date,
            evIns,
            sessionKey,
            legacyCumple,
            c1,
            c2,
            c3,
            o1Ins,
            o2Ins,
            o3Ins,
            observation ?? null,
            userId,
            now
          );
        } else {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, evIns, legacyCumple, c1, c2, c3, o1Ins, o2Ins, o3Ins, observation ?? null, userId, now);
        }
      } else if (hasCumple123) {
        if (hasSk) {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, session_key, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(
            id,
            criterion_id,
            evaluation_date,
            evIns,
            sessionKey,
            legacyCumple,
            c1,
            c2,
            c3,
            observation ?? null,
            userId,
            now
          );
        } else {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, evIns, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
        }
      } else if (hasSk) {
        db.prepare(
          "INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, session_key, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).run(id, criterion_id, evaluation_date, evIns, sessionKey, legacyCumple, observation ?? null, userId, now);
      } else {
        db.prepare(
          "INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        ).run(id, criterion_id, evaluation_date, evIns, legacyCumple, observation ?? null, userId, now);
      }
    } else {
      if (hasCumple123 && hasObs123) {
        if (hasSk) {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, session_key, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(
            id,
            criterion_id,
            evaluation_date,
            sessionKey,
            legacyCumple,
            c1,
            c2,
            c3,
            o1Ins,
            o2Ins,
            o3Ins,
            observation ?? null,
            userId,
            now
          );
        } else {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, legacyCumple, c1, c2, c3, o1Ins, o2Ins, o3Ins, observation ?? null, userId, now);
        }
      } else if (hasCumple123) {
        if (hasSk) {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, session_key, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, sessionKey, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
        } else {
          db.prepare(
            "INSERT INTO standard_findings (id, criterion_id, evaluation_date, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).run(id, criterion_id, evaluation_date, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
        }
      } else if (hasSk) {
        db.prepare(
          "INSERT INTO standard_findings (id, criterion_id, evaluation_date, session_key, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        ).run(id, criterion_id, evaluation_date, sessionKey, legacyCumple, observation ?? null, userId, now);
      } else {
        db.prepare(
          "INSERT INTO standard_findings (id, criterion_id, evaluation_date, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).run(id, criterion_id, evaluation_date, legacyCumple, observation ?? null, userId, now);
      }
    }
    const cntSk = hasSk ? " AND session_key = ?" : "";
    let countForVisit: number;
    if (hasEv) {
      if (careLevelExists) {
        if (careLevel && careLevel !== "") {
          countForVisit = (
            db
              .prepare(
                "SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?" +
                  cntSk
              )
              .get(
                ...(hasSk
                  ? [evaluation_date, careLevel, evalLabel, sessionKey]
                  : [evaluation_date, careLevel, evalLabel])
              ) as { c: number }
          ).c;
        } else {
          countForVisit = (
            db
              .prepare(
                "SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?" +
                  cntSk
              )
              .get(
                ...(hasSk ? [evaluation_date, evalLabel, sessionKey] : [evaluation_date, evalLabel])
              ) as { c: number }
          ).c;
        }
      } else {
        countForVisit = (
          db
            .prepare(
              "SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND IFNULL(evaluator_label,'') = ?" + cntSk
            )
            .get(
              ...(hasSk ? [evaluation_date, evalLabel, sessionKey] : [evaluation_date, evalLabel])
            ) as { c: number }
        ).c;
      }
    } else if (careLevelExists) {
      if (careLevel && careLevel !== "") {
        countForVisit = (
          db
            .prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ?" + cntSk)
            .get(
              ...(hasSk ? [evaluation_date, careLevel, sessionKey] : [evaluation_date, careLevel])
            ) as { c: number }
        ).c;
      } else {
        countForVisit = (
          db
            .prepare(
              "SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')" +
                cntSk
            )
            .get(
              ...(hasSk ? [evaluation_date, sessionKey] : [evaluation_date])
            ) as { c: number }
        ).c;
      }
    } else {
      countForVisit = (
        db
          .prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ?" + cntSk)
          .get(...(hasSk ? [evaluation_date, sessionKey] : [evaluation_date])) as { c: number }
      ).c;
    }
    if (countForVisit === 1) {
      const careName = careLevel && careLevelExists
        ? (db.prepare("SELECT name FROM care_levels WHERE id = ?").get(careLevel) as { name: string } | undefined)?.name ?? "Centro"
        : "Sin especificar";
      const who = evalLabel ? ` · ${evalLabel}` : "";
      pushNotification("Nueva medición de estándares", `${evaluation_date} · ${careName}${who}`, "info", "/mediciones-guardadas");
    }
    return res.status(201).json({ id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // eslint-disable-next-line no-console
    console.error("POST /standard-findings error:", msg);
    return res.status(500).json({ error: "Error al guardar", detail: msg });
  }
});

// Historial de cumplimiento por est?ndar (para gr?ficos en vivo)
app.get("/standards/:id/compliance-history", authRequired, (req, res) => {
  const { id } = req.params;
  const limit = Math.min(Number(req.query.limit) || 24, 120);
  const rows = db
    .prepare(
      `SELECT sf.evaluation_date,
        COUNT(*) as total,
        SUM(sf.cumple) as cumple
       FROM standard_findings sf
       JOIN standard_criteria sc ON sc.id = sf.criterion_id
       WHERE sc.standard_id = ?
       GROUP BY sf.evaluation_date
       ORDER BY sf.evaluation_date DESC
       LIMIT ?`
    )
    .all(id, limit) as { evaluation_date: string; total: number; cumple: number }[];
  const items = rows.map((r) => ({
    evaluation_date: r.evaluation_date,
    total: r.total,
    cumple: r.cumple,
    compliance_pct: r.total > 0 ? Math.round((r.cumple / r.total) * 1000) / 10 : 0,
  }));
  return res.json({ items });
});

// Todas las visitas (fecha + centro) - para listar mediciones guardadas
app.get("/visits", authRequired, (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 80, 200);
  const hasCareLevel = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
  const hasEv = standardFindingsHasEvaluatorLabel();
  let rows: { evaluation_date: string; care_level_id: string | null; evaluator_label: string }[];
  if (careLevelExists && hasEv) {
    rows = db
      .prepare(
        `SELECT DISTINCT evaluation_date,
          CASE WHEN care_level_id IS NULL OR care_level_id = '' THEN NULL ELSE care_level_id END as care_level_id,
          IFNULL(evaluator_label, '') as evaluator_label
         FROM standard_findings
         ORDER BY evaluation_date DESC, care_level_id, evaluator_label
         LIMIT ?`
      )
      .all(limit) as { evaluation_date: string; care_level_id: string | null; evaluator_label: string }[];
  } else if (careLevelExists) {
    rows = db
      .prepare(
        `SELECT DISTINCT evaluation_date,
          CASE WHEN care_level_id IS NULL OR care_level_id = '' THEN NULL ELSE care_level_id END as care_level_id,
          '' as evaluator_label
         FROM standard_findings
         ORDER BY evaluation_date DESC, care_level_id
         LIMIT ?`
      )
      .all(limit) as { evaluation_date: string; care_level_id: string | null; evaluator_label: string }[];
  } else {
    rows = db
      .prepare(
        `SELECT DISTINCT evaluation_date, NULL as care_level_id, '' as evaluator_label FROM standard_findings
         ORDER BY evaluation_date DESC LIMIT ?`
      )
      .all(limit) as { evaluation_date: string; care_level_id: string | null; evaluator_label: string }[];
  }
  const careLevelRows = db.prepare("SELECT id, name FROM care_levels").all() as { id: string; name: string }[];
  const careByName = new Map(careLevelRows.map((r) => [r.id, r.name]));
  const items = rows.map((r) => ({
    evaluation_date: r.evaluation_date,
    care_level_id: r.care_level_id,
    care_level_name: r.care_level_id ? careByName.get(r.care_level_id) ?? "Sin especificar" : "Sin especificar lugar",
    evaluator_label: r.evaluator_label || "",
  }));
  return res.json({ items });
});

// Resumen de visitas con % cumplimiento para gr?ficas de comparaci?n
app.get("/visits-summary", authRequired, (req, res) => {
  const care_level_id = req.query.care_level_id as string | undefined;
  const evaluator_label = normalizeEvaluatorLabel(req.query.evaluator_label as string | undefined);
  const rawSessionKey = req.query.session_key as string | undefined;
  const hasSessionKeyFilter = rawSessionKey != null && String(rawSessionKey).trim() !== "";
  const session_key = hasSessionKeyFilter ? normalizeSessionKey(rawSessionKey) : "default";
  const limit = Math.min(Number(req.query.limit) || 100, 200);
  const hasCareLevel = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
  const hasEv = standardFindingsHasEvaluatorLabel();
  const sfCols = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  const hasCumple123 = sfCols.some((c) => c.name === "cumple_1");
  const hasObs123 = sfCols.some((c) => c.name === "observacion_1");

  const hasSkSum = standardFindingsHasSessionKey();
  const skSumFilter = hasSkSum && hasSessionKeyFilter ? " AND IFNULL(sf.session_key,'default') = ? " : "";
  const careFilter = careLevelExists && care_level_id && care_level_id !== "" ? "AND sf.care_level_id = ?" : "";
  const evFilter = hasEv && evaluator_label !== "" ? " AND IFNULL(sf.evaluator_label,'') = ? " : "";
  const params: string[] = [];
  if (careFilter) params.push(care_level_id as string);
  if (evFilter) params.push(evaluator_label);
  if (skSumFilter) params.push(session_key);
  const rows = db
    .prepare(
      `SELECT
        sf.evaluation_date,
        ${careLevelExists ? "CASE WHEN sf.care_level_id IS NULL OR sf.care_level_id = '' THEN NULL ELSE sf.care_level_id END" : "NULL"} as care_level_id,
        ${hasEv ? "IFNULL(sf.evaluator_label, '')" : "''"} as evaluator_label,
        ${hasSkSum ? "IFNULL(sf.session_key, 'default')" : "'default'"} as session_key,
        sf.cumple,
        ${hasCumple123 ? "sf.cumple_1, sf.cumple_2, sf.cumple_3" : "NULL as cumple_1, NULL as cumple_2, NULL as cumple_3"},
        ${hasObs123 ? "sf.observacion_1, sf.observacion_2, sf.observacion_3" : "NULL as observacion_1, NULL as observacion_2, NULL as observacion_3"}
       FROM standard_findings sf
       WHERE 1=1 ${careFilter}${evFilter}${skSumFilter}`
    )
    .all(...params) as {
    evaluation_date: string;
    care_level_id: string | null;
    evaluator_label: string;
    session_key: string;
    cumple: number | null;
    cumple_1: number | null;
    cumple_2: number | null;
    cumple_3: number | null;
    observacion_1: number | null;
    observacion_2: number | null;
    observacion_3: number | null;
  }[];

  const careLevelRows = db.prepare("SELECT id, name FROM care_levels").all() as { id: string; name: string }[];
  const careByName = new Map(careLevelRows.map((r) => [r.id, r.name]));
  const grouped = new Map<
    string,
    {
      evaluation_date: string;
      care_level_id: string | null;
      evaluator_label: string;
      session_key: string;
      total: number;
      cumple: number;
    }
  >();
  for (const r of rows) {
    const key = `${r.evaluation_date}|${r.care_level_id ?? ""}|${r.evaluator_label || ""}|${r.session_key || "default"}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        evaluation_date: r.evaluation_date,
        care_level_id: r.care_level_id,
        evaluator_label: r.evaluator_label || "",
        session_key: r.session_key || "default",
        total: 0,
        cumple: 0,
      });
    }
    const g = grouped.get(key)!;
    const ordered = [r.cumple_1, r.cumple_2, r.cumple_3, r.observacion_1, r.observacion_2, r.observacion_3];
    const firstBinary = ordered.find((v) => v === 0 || v === 1);
    if (firstBinary === 1) {
      g.total += 1;
      g.cumple += 1;
      continue;
    }
    if (firstBinary === 0) {
      g.total += 1;
      continue;
    }
    if (ordered.some((v) => v === 2)) {
      // "No aplica": no cuenta en medición.
      continue;
    }
    if (r.cumple === 1) {
      g.total += 1;
      g.cumple += 1;
    } else if (r.cumple === 0) {
      g.total += 1;
    }
  }

  const items = [...grouped.values()]
    .sort((a, b) => {
      if (a.evaluation_date !== b.evaluation_date) return a.evaluation_date < b.evaluation_date ? 1 : -1;
      const ca = a.care_level_id || "";
      const cb = b.care_level_id || "";
      if (ca !== cb) return ca.localeCompare(cb);
      const ea = a.evaluator_label || "";
      const eb = b.evaluator_label || "";
      if (ea !== eb) return ea.localeCompare(eb);
      return (a.session_key || "").localeCompare(b.session_key || "");
    })
    .slice(0, limit)
    .map((r) => ({
      evaluation_date: r.evaluation_date,
      care_level_id: r.care_level_id,
      care_level_name: r.care_level_id ? careByName.get(r.care_level_id) ?? "Sin especificar" : "Sin especificar lugar",
      evaluator_label: r.evaluator_label || "",
      session_key: r.session_key || "default",
      total: r.total,
      cumple: r.cumple,
      compliance_pct: r.total > 0 ? Math.round((r.cumple / r.total) * 1000) / 10 : 0,
    }));
  return res.json({ items });
});

const evaluationSessionsQuerySchema = z.object({
  evaluation_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  care_level_id: z.union([z.string().uuid(), z.literal("")]).optional(),
  evaluator_label: z.string().max(200).optional().nullable(),
});

const evaluationSessionCreateSchema = z.object({
  evaluation_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  care_level_id: z.union([z.string().uuid(), z.literal("")]).optional().nullable(),
  evaluator_label: z.string().max(200).optional().nullable(),
  title: z.string().min(1).max(120),
  kind: z.enum(["medicion", "seguimiento"]),
});

/** Espacios de medición/seguimiento por visita (session_key + título + tipo) */
app.get("/evaluation-sessions", authRequired, (req, res) => {
  const parsed = evaluationSessionsQuerySchema.safeParse({
    evaluation_date: req.query.evaluation_date,
    care_level_id: req.query.care_level_id,
    evaluator_label: req.query.evaluator_label,
  });
  if (!parsed.success) return res.status(400).json({ error: "Parámetros inválidos" });
  if (!standardFindingsHasSessionKey()) {
    return res.json({
      items: [{ session_key: "default", title: "Principal", kind: "medicion" as const, sort_index: 0 }],
    });
  }
  const ed = parsed.data.evaluation_date;
  const ev = normalizeEvaluatorLabel(parsed.data.evaluator_label);
  const care = parsed.data.care_level_id && parsed.data.care_level_id !== "" ? parsed.data.care_level_id : "";
  const hasSfCare = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  const sfCareExists = hasSfCare.some((c) => c.name === "care_level_id");
  let keysFromFindings: { session_key: string }[];
  if (sfCareExists) {
    if (care) {
      keysFromFindings = db
        .prepare(
          `SELECT DISTINCT IFNULL(session_key,'default') as session_key FROM standard_findings
           WHERE evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?`
        )
        .all(ed, care, ev) as { session_key: string }[];
    } else {
      keysFromFindings = db
        .prepare(
          `SELECT DISTINCT IFNULL(session_key,'default') as session_key FROM standard_findings
           WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?`
        )
        .all(ed, ev) as { session_key: string }[];
    }
  } else {
    keysFromFindings = db
      .prepare(
        `SELECT DISTINCT IFNULL(session_key,'default') as session_key FROM standard_findings
         WHERE evaluation_date = ? AND IFNULL(evaluator_label,'') = ?`
      )
      .all(ed, ev) as { session_key: string }[];
  }
  const keysSet = new Set(keysFromFindings.map((k) => k.session_key || "default"));
  if (keysSet.size === 0) keysSet.add("default");

  const esCols = db.prepare("PRAGMA table_info(evaluation_sessions)").all() as { name: string }[];
  const esHasKind = esCols.some((c) => c.name === "kind");
  const lblRows = esHasKind
    ? (db
        .prepare(
          `SELECT session_key, title, kind, sort_index FROM evaluation_sessions
           WHERE evaluation_date = ? AND IFNULL(care_level_id,'') = ? AND IFNULL(evaluator_label,'') = ?`
        )
        .all(ed, care, ev) as { session_key: string; title: string; kind: string; sort_index: number }[])
    : (db
        .prepare(
          `SELECT session_key, title, sort_index FROM evaluation_sessions
           WHERE evaluation_date = ? AND IFNULL(care_level_id,'') = ? AND IFNULL(evaluator_label,'') = ?`
        )
        .all(ed, care, ev) as { session_key: string; title: string; sort_index: number }[]).map((r) => ({
        ...r,
        kind: "medicion",
      }));
  const lblMap = new Map(lblRows.map((r) => [r.session_key, r]));

  const inferKind = (key: string): "medicion" | "seguimiento" => {
    if (key !== "default") {
      const m = lblMap.get(key);
      if (m && (m.kind === "seguimiento" || m.kind === "medicion")) return m.kind;
    }
    return ev.trim().startsWith("[S]") ? "seguimiento" : "medicion";
  };

  const merged: { session_key: string; title: string; kind: "medicion" | "seguimiento"; sort_index: number }[] = [];
  for (const k of keysSet) {
    const key = k || "default";
    const meta = lblMap.get(key);
    merged.push({
      session_key: key,
      title: meta?.title ?? (key === "default" ? "Principal" : "Espacio"),
      kind: (meta?.kind === "seguimiento" || meta?.kind === "medicion" ? meta.kind : inferKind(key)) as "medicion" | "seguimiento",
      sort_index: meta?.sort_index ?? (key === "default" ? 0 : 50),
    });
  }
  for (const r of lblRows) {
    if (!keysSet.has(r.session_key)) {
      merged.push({
        session_key: r.session_key,
        title: r.title,
        kind: (r.kind === "seguimiento" || r.kind === "medicion" ? r.kind : "medicion") as "medicion" | "seguimiento",
        sort_index: r.sort_index,
      });
    }
  }
  merged.sort((a, b) => a.sort_index - b.sort_index || a.title.localeCompare(b.title, "es"));
  return res.json({ items: merged });
});

app.post("/evaluation-sessions", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  if (!standardFindingsHasSessionKey()) {
    return res.status(400).json({ error: "Espacios adicionales no disponibles; reinicie el servidor tras actualizar la base." });
  }
  const parsed = evaluationSessionCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inválidos" });
  const ev = normalizeEvaluatorLabel(parsed.data.evaluator_label);
  const care = parsed.data.care_level_id && parsed.data.care_level_id !== "" ? parsed.data.care_level_id : "";
  const session_key = randomUUID();
  const maxSort = (
    db
      .prepare(
        `SELECT COALESCE(MAX(sort_index), -1) as m FROM evaluation_sessions
         WHERE evaluation_date = ? AND IFNULL(care_level_id,'') = ? AND IFNULL(evaluator_label,'') = ?`
      )
      .get(parsed.data.evaluation_date, care, ev) as { m: number }
  ).m;
  const now = new Date().toISOString();
  const esCols = db.prepare("PRAGMA table_info(evaluation_sessions)").all() as { name: string }[];
  if (esCols.some((c) => c.name === "kind")) {
    db.prepare(
      `INSERT INTO evaluation_sessions (evaluation_date, care_level_id, evaluator_label, session_key, title, kind, sort_index, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      parsed.data.evaluation_date,
      care,
      ev,
      session_key,
      parsed.data.title.trim(),
      parsed.data.kind,
      maxSort + 1,
      now
    );
  } else {
    db.prepare(
      `INSERT INTO evaluation_sessions (evaluation_date, care_level_id, evaluator_label, session_key, title, sort_index, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(parsed.data.evaluation_date, care, ev, session_key, parsed.data.title.trim(), maxSort + 1, now);
  }
  return res.status(201).json({ session_key, title: parsed.data.title.trim(), kind: parsed.data.kind });
});

// Datos completos de una visita: est?ndares con criterios y hallazgos
app.get("/visit-data", authRequired, (req, res) => {
  const evaluation_date = req.query.evaluation_date as string | undefined;
  const care_level_id = req.query.care_level_id as string | undefined;
  if (!evaluation_date || !/^\d{4}-\d{2}-\d{2}$/.test(evaluation_date)) {
    return res.status(400).json({ error: "evaluation_date (YYYY-MM-DD) requerido" });
  }
  const standards = db.prepare("SELECT id, name, code FROM standards ORDER BY COALESCE(sort_order, 999), code").all() as { id: string; name: string; code: string }[];
  const hasCareLevel = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
  const criteriaByStd = new Map<
    string,
    {
      id: string;
      name: string;
      code: string;
      standard_id: string;
      medio_verificacion: string | null;
      section_header: string | null;
      estandar: string | null;
      sort_order: number;
    }[]
  >();
  const critCols = db.prepare("PRAGMA table_info(standard_criteria)").all() as { name: string }[];
  const hasSectionHeader = critCols.some((c) => c.name === "section_header");
  const hasEstandar = critCols.some((c) => c.name === "estandar");
  const hasSortOrder = critCols.some((c) => c.name === "sort_order");
  for (const s of standards) {
    const critSelect = [
      "id", "name", "code", "standard_id", "medio_verificacion",
      hasSectionHeader ? "section_header" : "NULL as section_header",
      hasEstandar ? "estandar" : "NULL as estandar",
      hasSortOrder ? "sort_order" : "0 as sort_order",
    ].join(", ");
    const crit = db.prepare(
      `SELECT ${critSelect} FROM standard_criteria WHERE standard_id = ? ORDER BY sort_order, code`
    ).all(s.id) as { id: string; name: string; code: string; standard_id: string; medio_verificacion: string | null; section_header: string | null; estandar: string | null }[];
    criteriaByStd.set(s.id, crit);
  }
  const sfCols = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  const hasCumple123 = sfCols.some((c) => c.name === "cumple_1");
  const hasObs123 = sfCols.some((c) => c.name === "observacion_1");
  const findingsSelect =
    hasCumple123 && hasObs123
      ? "criterion_id, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation"
      : hasCumple123
        ? "criterion_id, cumple, cumple_1, cumple_2, cumple_3, NULL as observacion_1, NULL as observacion_2, NULL as observacion_3, observation"
        : "criterion_id, cumple, NULL as cumple_1, NULL as cumple_2, NULL as cumple_3, NULL as observacion_1, NULL as observacion_2, NULL as observacion_3, observation";
  type FindingRow = {
    criterion_id: string;
    cumple: number;
    cumple_1: number | null;
    cumple_2: number | null;
    cumple_3: number | null;
    observacion_1: number | null;
    observacion_2: number | null;
    observacion_3: number | null;
    observation: string | null;
  };
  const hasSkVisit = standardFindingsHasSessionKey();
  const sessionKeyVisit = hasSkVisit ? normalizeSessionKey(req.query.session_key) : "default";
  const skVisitSql = hasSkVisit ? " AND session_key = ?" : "";
  const hasEvVisit = standardFindingsHasEvaluatorLabel();
  const evalLabelVisit = hasEvVisit ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
  let findingsRows: FindingRow[];
  if (careLevelExists) {
    if (care_level_id && care_level_id !== "") {
      findingsRows = hasEvVisit
        ? (db
            .prepare(
              `SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?` +
                skVisitSql
            )
            .all(
              ...(hasSkVisit
                ? [evaluation_date, care_level_id, evalLabelVisit, sessionKeyVisit]
                : [evaluation_date, care_level_id, evalLabelVisit])
            ) as FindingRow[])
        : (db
            .prepare(
              `SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ?` + skVisitSql
            )
            .all(
              ...(hasSkVisit ? [evaluation_date, care_level_id, sessionKeyVisit] : [evaluation_date, care_level_id])
            ) as FindingRow[]);
    } else {
      findingsRows = hasEvVisit
        ? (db
            .prepare(
              `SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?` +
                skVisitSql
            )
            .all(
              ...(hasSkVisit ? [evaluation_date, evalLabelVisit, sessionKeyVisit] : [evaluation_date, evalLabelVisit])
            ) as FindingRow[])
        : (db
            .prepare(
              `SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')` +
                skVisitSql
            )
            .all(...(hasSkVisit ? [evaluation_date, sessionKeyVisit] : [evaluation_date])) as FindingRow[]);
    }
  } else {
    findingsRows = hasEvVisit
      ? (db
          .prepare(
            `SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND IFNULL(evaluator_label,'') = ?` +
              skVisitSql
          )
          .all(
            ...(hasSkVisit ? [evaluation_date, evalLabelVisit, sessionKeyVisit] : [evaluation_date, evalLabelVisit])
          ) as FindingRow[])
      : (db
          .prepare(`SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ?` + skVisitSql)
          .all(...(hasSkVisit ? [evaluation_date, sessionKeyVisit] : [evaluation_date])) as FindingRow[]);
  }
  const findingsByCriterion = new Map(
    findingsRows.map((f) => [
      f.criterion_id,
      {
        cumple: f.cumple as 0 | 1,
        cumple_1: f.cumple_1 as 0 | 1 | 2 | null,
        cumple_2: f.cumple_2 as 0 | 1 | 2 | null,
        cumple_3: f.cumple_3 as 0 | 1 | 2 | null,
        observacion_1: f.observacion_1 as 0 | 1 | 2 | null,
        observacion_2: f.observacion_2 as 0 | 1 | 2 | null,
        observacion_3: f.observacion_3 as 0 | 1 | 2 | null,
        observation: f.observation,
      },
    ])
  );
  const totalCriteria = db.prepare("SELECT COUNT(*) as c FROM standard_criteria").get() as { c: number };
  const items = standards.map((s) => {
    const criteria = (criteriaByStd.get(s.id) ?? []).map((c) => ({
      ...c,
      finding: findingsByCriterion.get(c.id) ?? null,
    }));
    return { ...s, criteria };
  });
  return res.json({ items, total_criteria: totalCriteria.c });
});

// Borrar una medición completa (todos los hallazgos de esa fecha y centro)
app.delete("/visit", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const evaluation_date = req.query.evaluation_date as string | undefined;
  const care_level_id = req.query.care_level_id as string | undefined;
  if (!evaluation_date || !/^\d{4}-\d{2}-\d{2}$/.test(evaluation_date)) {
    return res.status(400).json({ error: "evaluation_date (YYYY-MM-DD) requerido" });
  }
  const hasCareLevel = db.prepare("PRAGMA table_info(standard_findings)").all() as { name: string }[];
  const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
  const hasEvDel = standardFindingsHasEvaluatorLabel();
  const evalLabelDel = hasEvDel ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
  const deleteSessionMeta = (care: string) => {
    try {
      db.prepare(
        `DELETE FROM evaluation_sessions WHERE evaluation_date = ? AND IFNULL(care_level_id,'') = ? AND IFNULL(evaluator_label,'') = ?`
      ).run(evaluation_date, care, evalLabelDel);
    } catch {
      /* tabla opcional */
    }
  };
  if (careLevelExists) {
    if (care_level_id && care_level_id !== "") {
      const result = hasEvDel
        ? db
            .prepare(
              "DELETE FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?"
            )
            .run(evaluation_date, care_level_id, evalLabelDel)
        : db.prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ?").run(evaluation_date, care_level_id);
      deleteSessionMeta(care_level_id);
      return res.json({ deleted: result.changes });
    }
    const result = hasEvDel
      ? db
          .prepare(
            "DELETE FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?"
          )
          .run(evaluation_date, evalLabelDel)
      : db
          .prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')")
          .run(evaluation_date);
    deleteSessionMeta("");
    return res.json({ deleted: result.changes });
  }
  const result = hasEvDel
    ? db
        .prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND IFNULL(evaluator_label,'') = ?")
        .run(evaluation_date, evalLabelDel)
    : db.prepare("DELETE FROM standard_findings WHERE evaluation_date = ?").run(evaluation_date);
  deleteSessionMeta("");
  return res.json({ deleted: result.changes });
});

// Mediciones guardadas (fecha + lugar) por est?ndar - para listar y seleccionar
app.get("/standards/:id/measurements", authRequired, (req, res) => {
  const { id } = req.params;
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const hasEvM = standardFindingsHasEvaluatorLabel();
  const wantEvFilter =
    hasEvM &&
    req.query.evaluator_label !== undefined &&
    String(req.query.evaluator_label).trim() !== "";
  const evalF = wantEvFilter ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
  const selEv = hasEvM ? ", IFNULL(sf.evaluator_label,'') as evaluator_label" : ", '' as evaluator_label";
  const evClause = wantEvFilter ? " AND IFNULL(sf.evaluator_label,'') = ?" : "";
  const paramsM: unknown[] = [id];
  if (wantEvFilter) paramsM.push(evalF);
  paramsM.push(limit);
  const rows = db
    .prepare(
      `SELECT DISTINCT sf.evaluation_date,
        CASE WHEN sf.care_level_id IS NULL OR sf.care_level_id = '' THEN NULL ELSE sf.care_level_id END as care_level_id
        ${selEv}
       FROM standard_findings sf
       JOIN standard_criteria sc ON sc.id = sf.criterion_id
       WHERE sc.standard_id = ?${evClause}
       ORDER BY sf.evaluation_date DESC
       LIMIT ?`
    )
    .all(...paramsM) as { evaluation_date: string; care_level_id: string | null; evaluator_label: string }[];
  const careLevelRows = db.prepare("SELECT id, name FROM care_levels").all() as { id: string; name: string }[];
  const careByName = new Map(careLevelRows.map((r) => [r.id, r.name]));
  const items = rows.map((r) => ({
    evaluation_date: r.evaluation_date,
    care_level_id: r.care_level_id,
    care_level_name: r.care_level_id ? careByName.get(r.care_level_id) ?? "Sin especificar" : "Sin especificar lugar",
    evaluator_label: r.evaluator_label || "",
  }));
  return res.json({ items });
});

// Hallazgos por est?ndar, fecha y lugar (para mostrar el formulario pre-llenado)
app.get("/standards/:id/findings", authRequired, (req, res) => {
  const { id } = req.params;
  const evaluation_date = req.query.evaluation_date as string | undefined;
  const care_level_id = req.query.care_level_id as string | undefined;
  if (!evaluation_date || !/^\d{4}-\d{2}-\d{2}$/.test(evaluation_date)) {
    return res.status(400).json({ error: "evaluation_date (YYYY-MM-DD) requerido" });
  }
  const hasEvF = standardFindingsHasEvaluatorLabel();
  const evalLabelF = hasEvF ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
  const evSql = hasEvF ? " AND IFNULL(sf.evaluator_label,'') = ?" : "";
  let rows: (StandardFindingRow & { criterion_name: string; criterion_code: string })[];
  if (care_level_id && care_level_id !== "") {
    rows = hasEvF
      ? (db
          .prepare(
            `SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND sf.care_level_id = ?${evSql}
         ORDER BY sc.sort_order, sc.code`
          )
          .all(id, evaluation_date, care_level_id, evalLabelF) as (StandardFindingRow & { criterion_name: string; criterion_code: string })[])
      : (db
          .prepare(
            `SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND sf.care_level_id = ?
         ORDER BY sc.sort_order, sc.code`
          )
          .all(id, evaluation_date, care_level_id) as (StandardFindingRow & { criterion_name: string; criterion_code: string })[]);
  } else {
    rows = hasEvF
      ? (db
          .prepare(
            `SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND (sf.care_level_id IS NULL OR sf.care_level_id = '')${evSql}
         ORDER BY sc.sort_order, sc.code`
          )
          .all(id, evaluation_date, evalLabelF) as (StandardFindingRow & { criterion_name: string; criterion_code: string })[])
      : (db
          .prepare(
            `SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND (sf.care_level_id IS NULL OR sf.care_level_id = '')
         ORDER BY sc.sort_order, sc.code`
          )
          .all(id, evaluation_date) as (StandardFindingRow & { criterion_name: string; criterion_code: string })[]);
  }
  return res.json({ items: rows });
});

// Surveys (encuestas) y mediciones por encuesta
const surveySchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1),
  description: z.string().optional().nullable(),
});

app.get("/surveys", authRequired, (_req, res) => {
  const rows = db.prepare("SELECT id, name, code, description, created_at FROM surveys ORDER BY code").all() as SurveyRow[];
  return res.json({ items: rows });
});

app.post("/surveys", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = surveySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO surveys (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, parsed.data.name, parsed.data.code, parsed.data.description ?? null, now);
  pushNotification("Nueva encuesta (plantilla) creada", parsed.data.name, "info", "/encuestas");
  return res.status(201).json({ id });
});

app.put("/surveys/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = surveySchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const { id } = req.params;
  const existing = db.prepare("SELECT id FROM surveys WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "No encontrado" });
  const p = parsed.data;
  db.prepare("UPDATE surveys SET name = COALESCE(?, name), code = COALESCE(?, code), description = COALESCE(?, description) WHERE id = ?")
    .run(p.name ?? null, p.code ?? null, p.description ?? null, id);
  return res.json({ ok: true });
});

app.delete("/surveys/:id", authRequired, requireRole(["admin"]), (req, res) => {
  const { id } = req.params;
  db.prepare("DELETE FROM survey_results WHERE survey_id = ?").run(id);
  db.prepare("DELETE FROM surveys WHERE id = ?").run(id);
  return res.json({ ok: true });
});

const surveyResultSchema = z.object({
  survey_id: z.string().uuid(),
  period_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  value: z.number(),
  respondents_count: z.number().int().optional().nullable(),
});

app.get("/surveys/:id/results", authRequired, (req, res) => {
  const { id } = req.params;
  const limit = Math.min(Number(req.query.limit) || 24, 120);
  const rows = db.prepare("SELECT id, survey_id, period_date, value, respondents_count, created_at FROM survey_results WHERE survey_id = ? ORDER BY period_date DESC LIMIT ?")
    .all(id, limit) as SurveyResultRow[];
  return res.json({ items: rows });
});

app.post("/survey-results", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = surveyResultSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO survey_results (id, survey_id, period_date, value, respondents_count, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, parsed.data.survey_id, parsed.data.period_date, parsed.data.value, parsed.data.respondents_count ?? null, now);
  return res.status(201).json({ id });
});

const surveyResultItemSchema = z.object({
  period_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  value: z.number(),
  respondents_count: z.number().int().optional().nullable(),
});

const surveyResultsBulkSchema = z.object({
  survey_id: z.string().uuid(),
  items: z.array(surveyResultItemSchema).min(1).max(500),
});

// === Encuestas tipo Excel (satisfacci?n) ===
app.get("/survey-forms", authRequired, (_req, res) => {
  const rows = db.prepare("SELECT id, name, code, created_at FROM survey_forms ORDER BY code").all();
  return res.json({ items: rows });
});

app.get("/survey-forms/:id", authRequired, (req, res) => {
  const { id } = req.params;
  const form = db.prepare("SELECT id, name, code FROM survey_forms WHERE id = ?").get(id) as { id: string; name: string; code: string } | undefined;
  if (!form) return res.status(404).json({ error: "Formulario no encontrado" });
  const questions = db.prepare(
    "SELECT id, number, text, type, sort_order FROM survey_form_questions WHERE form_id = ? ORDER BY sort_order"
  ).all(id) as { id: string; number: string; text: string; type: string; sort_order: number }[];
  const optionsByQ = new Map<string, { id: string; text: string; weight: number }[]>();
  for (const q of questions) {
    const opts = db.prepare(
      "SELECT id, text, weight FROM survey_form_options WHERE question_id = ? ORDER BY sort_order"
    ).all(q.id) as { id: string; text: string; weight: number }[];
    optionsByQ.set(q.id, opts);
  }
  const items = questions.map((q) => ({
    ...q,
    options: optionsByQ.get(q.id) ?? [],
  }));
  return res.json({ ...form, questions: items });
});

app.get("/survey-instances", authRequired, (req, res) => {
  const form_id = req.query.form_id as string | undefined;
  const from = (req.query.from as string) || new Date().toISOString().slice(0, 10);
  const to = req.query.to as string | undefined;
  const siEvList = surveyInstancesHasEvaluatorLabel();
  const evSel = siEvList ? "si.evaluator_label" : "'' as evaluator_label";
  // respondent_count = cuántos encuestados se consideraron (calculado como el max respondent_index que existe en respuestas)
  // Si no hay respuestas, será NULL.
  let sql =
    `SELECT si.id, si.form_id, si.evaluation_date, si.care_level_id, ${evSel}, si.created_at, ` +
    "(SELECT MAX(r.respondent_index) FROM survey_instance_responses r WHERE r.instance_id = si.id) AS respondent_count " +
    "FROM survey_instances si WHERE 1=1";
  const params: unknown[] = [];
  if (form_id) { sql += " AND si.form_id = ?"; params.push(form_id); }
  sql += " AND date(si.evaluation_date) >= date(?)";
  params.push(from);
  if (to) { sql += " AND date(si.evaluation_date) <= date(?)"; params.push(to); }
  sql += " ORDER BY si.evaluation_date DESC LIMIT 100";
  const rows = db.prepare(sql).all(...params) as {
    id: string;
    form_id: string;
    evaluation_date: string;
    care_level_id: string | null;
    evaluator_label?: string;
    created_at: string;
    respondent_count: number | null;
  }[];
  const careRows = db.prepare("SELECT id, name FROM care_levels").all() as { id: string; name: string }[];
  const careByName = new Map(careRows.map((r) => [r.id, r.name]));
  const items = rows.map((r) => ({
    ...r,
    evaluator_label: r.evaluator_label ?? "",
    respondentCount: r.respondent_count ?? 0,
    care_level_name: r.care_level_id ? careByName.get(r.care_level_id) ?? "?" : "Sin especificar",
  }));
  return res.json({ items });
});

app.post("/survey-instances", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = z
    .object({
      form_id: z.string().uuid(),
      evaluation_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      care_level_id: z.string().uuid().nullable().optional(),
      evaluator_label: z.string().max(200).optional().nullable(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const id = randomUUID();
  const now = new Date().toISOString();
  const siEvPost = surveyInstancesHasEvaluatorLabel();
  const evLab = siEvPost ? normalizeEvaluatorLabel(parsed.data.evaluator_label) : "";
  if (siEvPost) {
    db.prepare(
      "INSERT INTO survey_instances (id, form_id, evaluation_date, care_level_id, evaluator_label, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(id, parsed.data.form_id, parsed.data.evaluation_date, parsed.data.care_level_id ?? null, evLab, now);
  } else {
    db.prepare("INSERT INTO survey_instances (id, form_id, evaluation_date, care_level_id, created_at) VALUES (?, ?, ?, ?, ?)").run(
      id,
      parsed.data.form_id,
      parsed.data.evaluation_date,
      parsed.data.care_level_id ?? null,
      now
    );
  }
  const careName = parsed.data.care_level_id
    ? (db.prepare("SELECT name FROM care_levels WHERE id = ?").get(parsed.data.care_level_id) as { name: string } | undefined)?.name ?? "Centro"
    : "Sin especificar";
  const labelNote = evLab ? ` · ${evLab}` : "";
  pushNotification(
    "Nueva encuesta creada",
    `${parsed.data.evaluation_date} · ${careName}${labelNote}`,
    "info",
    "/encuestas"
  );
  return res.status(201).json({ id });
});

app.get("/survey-instances/:id", authRequired, (req, res) => {
  const { id } = req.params;
  const siEvGet = surveyInstancesHasEvaluatorLabel();
  const inst = (
    siEvGet
      ? db.prepare("SELECT id, form_id, evaluation_date, care_level_id, evaluator_label FROM survey_instances WHERE id = ?").get(id)
      : db.prepare("SELECT id, form_id, evaluation_date, care_level_id FROM survey_instances WHERE id = ?").get(id)
  ) as
    | { id: string; form_id: string; evaluation_date: string; care_level_id: string | null; evaluator_label?: string }
    | undefined;
  if (!inst) return res.status(404).json({ error: "Instancia no encontrada" });
  const formMeta = db.prepare("SELECT code FROM survey_forms WHERE id = ?").get(inst.form_id) as { code: string } | undefined;
  const form_code = formMeta?.code ?? "";
  const evaluator_label = siEvGet ? (inst.evaluator_label ?? "") : "";
  const careLevels = db.prepare("SELECT id, name FROM care_levels").all() as { id: string; name: string }[];
  const careByName = new Map(careLevels.map((c) => [c.id, c.name]));
  const care_level_name = inst.care_level_id ? (careByName.get(inst.care_level_id) ?? "Sin especificar") : "Sin especificar";
  const questions = db.prepare(
    "SELECT id, number, text, type, sort_order FROM survey_form_questions WHERE form_id = ? ORDER BY sort_order"
  ).all(inst.form_id) as { id: string; number: string; text: string; type: string; sort_order: number }[];
  const optionsByQ = new Map<string, { id: string; text: string; weight: number }[]>();
  for (const q of questions) {
    const opts = db.prepare("SELECT id, text, weight FROM survey_form_options WHERE question_id = ? ORDER BY sort_order")
      .all(q.id) as { id: string; text: string; weight: number }[];
    optionsByQ.set(q.id, opts);
  }
  const responses = db.prepare(
    "SELECT respondent_index, question_id, option_id FROM survey_instance_responses WHERE instance_id = ?"
  ).all(id) as { respondent_index: number; question_id: string; option_id: string }[];
  const observations = db.prepare(
    "SELECT respondent_index, question_id, observation_text FROM survey_response_observations WHERE instance_id = ?"
  ).all(id) as { respondent_index: number; question_id: string; observation_text: string }[];
  const responseObservations: Record<string, string> = Object.fromEntries(observations.map((o) => [`${o.respondent_index}:${o.question_id}`, o.observation_text]));
  const respSet = new Set(responses.map((r) => `${r.respondent_index}:${r.question_id}:${r.option_id}`));
  const optionToQ = new Map<string, string>();
  for (const q of questions) {
    for (const o of optionsByQ.get(q.id) ?? []) optionToQ.set(o.id, q.id);
  }
  const rows: { question_id: string; question_number: string; question_text: string; option_id: string; option_text: string; weight: number; respondents: number[] }[] = [];
  for (const q of questions) {
    for (const opt of optionsByQ.get(q.id) ?? []) {
      const respondents = responses.filter((r) => r.question_id === q.id && r.option_id === opt.id).map((r) => r.respondent_index);
      rows.push({
        question_id: q.id,
        question_number: q.number,
        question_text: q.text,
        option_id: opt.id,
        option_text: opt.text,
        weight: opt.weight,
        respondents: [...new Set(respondents)].sort((a, b) => a - b),
      });
    }
  }
  const maxResp = responses.length > 0 ? Math.max(...responses.map((r) => r.respondent_index)) : 0;
  const respondentCount = maxResp;
  return res.json({
    ...inst,
    form_code,
    evaluator_label,
    care_level_name,
    rows,
    respondentCount,
    responseObservations,
    questions: questions.map((q) => ({ ...q, options: optionsByQ.get(q.id) ?? [] })),
  });
});

const saveResponsesSchema = z.object({
  responses: z.array(z.object({
    respondent_index: z.number().int().min(1),
    question_id: z.string().uuid(),
    option_id: z.string().uuid(),
  })).max(5000),
  observations: z.array(z.object({
    respondent_index: z.number().int().min(1),
    question_id: z.string().uuid(),
    text: z.string().max(500),
  })).max(5000).optional(),
});
app.post("/survey-instances/:id/responses", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const { id } = req.params;
  const parsed = saveResponsesSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const existing = db.prepare("SELECT id FROM survey_instances WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Instancia no encontrada" });
  const now = new Date().toISOString();
  db.prepare("DELETE FROM survey_instance_responses WHERE instance_id = ?").run(id);
  db.prepare("DELETE FROM survey_response_observations WHERE instance_id = ?").run(id);
  const ins = db.prepare("INSERT INTO survey_instance_responses (id, instance_id, respondent_index, question_id, option_id, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  for (const r of parsed.data.responses) {
    ins.run(randomUUID(), id, r.respondent_index, r.question_id, r.option_id, now);
  }
  const obsIns = db.prepare(
    "INSERT OR REPLACE INTO survey_response_observations (instance_id, respondent_index, question_id, observation_text) VALUES (?, ?, ?, ?)"
  );
  for (const o of parsed.data.observations ?? []) {
    if (o.text.trim()) obsIns.run(id, o.respondent_index, o.question_id, o.text.trim());
  }
  return res.json({ ok: true, count: parsed.data.responses.length });
});

app.delete("/survey-instances/:id", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare("SELECT id FROM survey_instances WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Instancia no encontrada" });
  db.prepare("DELETE FROM survey_instance_responses WHERE instance_id = ?").run(id);
  db.prepare("DELETE FROM survey_instances WHERE id = ?").run(id);
  return res.json({ ok: true });
});

app.post("/survey-form-options", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = z.object({ question_id: z.string().uuid(), text: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos" });
  const q = db.prepare("SELECT id, type, number FROM survey_form_questions WHERE id = ?").get(parsed.data.question_id) as { id: string; type: string; number: string } | undefined;
  if (!q || q.type !== "observation") return res.status(400).json({ error: "Solo preguntas tipo observaci?n permiten agregar opciones" });
  const baseText = parsed.data.text.trim();
  const opts = db.prepare("SELECT COUNT(*) as c FROM survey_form_options WHERE question_id = ?").get(parsed.data.question_id) as { c: number };
  const now = new Date().toISOString();
  const ins = db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  let firstId: string;
  if (q.number === "11.4" || q.number === "12.12" || q.number === "13.4" || q.number === "14.4") {
    const scaleOpts: { text: string; weight: number }[] = [
      { text: `${baseText} — Mal`, weight: 0 },
      { text: `${baseText} — Regular`, weight: 50 },
      { text: `${baseText} — Bien`, weight: 75 },
      { text: `${baseText} — Muy bien`, weight: 100 },
    ];
    firstId = randomUUID();
    for (let i = 0; i < scaleOpts.length; i++) {
      const id = i === 0 ? firstId : randomUUID();
      ins.run(id, parsed.data.question_id, scaleOpts[i].text, scaleOpts[i].weight, opts.c + i, now);
    }
  } else {
    firstId = randomUUID();
    ins.run(firstId, parsed.data.question_id, baseText, 0, opts.c, now);
  }
  return res.status(201).json({ id: firstId });
});

app.post("/survey-form-options/remove-staff", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = z.object({
    question_id: z.string().uuid(),
    option_ids: z.array(z.string().uuid()).min(1).max(10),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inválidos" });
  const { question_id, option_ids } = parsed.data;
  const q = db.prepare("SELECT id, number FROM survey_form_questions WHERE id = ?").get(question_id) as { id: string; number: string } | undefined;
  if (!q || (q.number !== "11.4" && q.number !== "12.12" && q.number !== "13.4" && q.number !== "14.4")) return res.status(400).json({ error: "Solo las preguntas 11.4, 12.12, 13.4 y 14.4 permiten eliminar" });
  for (const id of option_ids) {
    db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(id);
  }
  for (const id of option_ids) {
    db.prepare("DELETE FROM survey_form_options WHERE id = ?").run(id);
  }
  return res.json({ ok: true, deleted: option_ids.length });
});

app.post("/survey-results/bulk", authRequired, requireRole(["admin", "calidad"]), (req, res) => {
  const parsed = surveyResultsBulkSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos inv?lidos. Formato: { survey_id, items: [{ period_date: YYYY-MM-DD, value, respondents_count? }] }" });
  const surveyId = parsed.data.survey_id;
  const existing = db.prepare("SELECT id FROM surveys WHERE id = ?").get(surveyId);
  if (!existing) return res.status(404).json({ error: "Encuesta no encontrada" });
  const now = new Date().toISOString();
  const inserted: string[] = [];
  for (const row of parsed.data.items) {
    const id = randomUUID();
    db.prepare("INSERT INTO survey_results (id, survey_id, period_date, value, respondents_count, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, surveyId, row.period_date, row.value, row.respondents_count ?? null, now);
    inserted.push(id);
  }
  return res.status(201).json({ inserted: inserted.length, ids: inserted });
});

const port = Number(process.env.PORT ?? 4000);

/** Revisa cada 30 min; los envíos reales solo en ventanas acordadas (ver maybePushScheduledReminders). */
const REMINDER_POLL_MS = 30 * 60 * 1000;
/** Mínimo de horas entre un recordatorio y el siguiente. */
const MIN_HOURS_BETWEEN_REMINDERS = 4;

/** Misma regla que en client/src/ui/AppLayout.tsx (banner de actividades de hoy). */
function isOccasionalTenPmSlot(date: Date): boolean {
  const seed = date.getDate() + date.getMonth() * 31 + date.getFullYear();
  return seed % 3 === 0;
}

function maybePushScheduledReminders() {
  const now = new Date();
  const h = now.getHours();
  const daytime = h >= 8 && h < 17; // 8:00–16:59 (incluye la hora de las 4pm)
  const evening = h >= 22 && h < 23 && isOccasionalTenPmSlot(now);
  if (!daytime && !evening) return;

  const todayCount = db.prepare(
    "SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada' AND date(scheduled_at) = date('now')"
  ).get() as { c: number };
  const tomorrowCount = db.prepare(
    "SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada' AND date(scheduled_at) = date('now', '+1 day')"
  ).get() as { c: number };
  const next7DaysCount = db.prepare(
    `SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada'
     AND date(scheduled_at) > date('now', '+1 day') AND date(scheduled_at) <= date('now', '+7 days')`
  ).get() as { c: number };
  const totalUpcoming = todayCount.c + tomorrowCount.c + next7DaysCount.c;
  if (totalUpcoming === 0) return;

  const countToday = db.prepare(
    `SELECT COUNT(*) as c FROM notifications WHERE title LIKE 'Recordatorio:%actividades%' AND date(created_at) = date('now')`
  ).get() as { c: number };

  if (daytime) {
    if (countToday.c >= 2) return;
    // Segundo recordatorio diurno solo después del mediodía (primero ~mañana, otro hasta las 4pm)
    if (countToday.c === 1 && h < 12) return;
  }
  if (evening && countToday.c >= 3) return;

  const lastReminder = db.prepare(
    `SELECT created_at FROM notifications WHERE title LIKE 'Recordatorio:%actividades%' ORDER BY created_at DESC LIMIT 1`
  ).get() as { created_at: string } | undefined;
  if (lastReminder) {
    const hoursSince = (Date.now() - new Date(lastReminder.created_at).getTime()) / (1000 * 60 * 60);
    if (hoursSince < MIN_HOURS_BETWEEN_REMINDERS) return;
  }

  const parts: string[] = [];
  if (todayCount.c > 0) parts.push(`${todayCount.c} para hoy`);
  if (tomorrowCount.c > 0) parts.push(`${tomorrowCount.c} para mañana`);
  if (next7DaysCount.c > 0) parts.push(`${next7DaysCount.c} en los próximos 7 días`);
  const msg = `${totalUpcoming} actividad(es) programada(s): ${parts.join(", ")}.`;
  pushNotification(
    "Recordatorio: actividades programadas",
    msg,
    "info",
    "/programacion"
  );
}

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`API escuchando en http://localhost:${port}`);
  maybePushScheduledReminders();
  setInterval(maybePushScheduledReminders, REMINDER_POLL_MS);
});


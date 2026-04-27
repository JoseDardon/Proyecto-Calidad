"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const node_crypto_1 = require("node:crypto");
const zod_1 = require("zod");
const db_1 = require("./db");
const auth_1 = require("./auth");
const middleware_1 = require("./middleware");
(0, db_1.initDb)();
// Seed: admin/admin si no existe ning?n usuario
const usersCount = db_1.db.prepare("SELECT COUNT(*) as c FROM users").get();
if (usersCount.c === 0) {
    db_1.db.prepare(`INSERT INTO users (id, username, password_hash, role, created_at)
     VALUES (?, ?, ?, ?, ?)`).run((0, node_crypto_1.randomUUID)(), "admin", (0, auth_1.hashPassword)("admin"), "admin", new Date().toISOString());
    // eslint-disable-next-line no-console
    console.log("Seed creado: usuario admin / contrase?a admin");
}
function normalizeEvaluatorLabel(raw) {
    if (raw == null)
        return "";
    return String(raw).trim().slice(0, 200);
}
function standardFindingsHasEvaluatorLabel() {
    const cols = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
    return cols.some((c) => c.name === "evaluator_label");
}
function surveyInstancesHasEvaluatorLabel() {
    const cols = db_1.db.prepare("PRAGMA table_info(survey_instances)").all();
    return cols.some((c) => c.name === "evaluator_label");
}
const app = (0, express_1.default)();
app.use((0, cors_1.default)({ origin: true, credentials: true }));
app.use(express_1.default.json({ limit: "1mb" }));
app.get("/health", (_req, res) => res.json({ ok: true }));
app.post("/auth/login", (req, res) => {
    const parsed = auth_1.loginBodySchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const user = (0, auth_1.findUserByUsername)(parsed.data.username);
    if (!user)
        return res.status(401).json({ error: "Credenciales inv?lidas" });
    if (!(0, auth_1.verifyPassword)(parsed.data.password, user.password_hash))
        return res.status(401).json({ error: "Credenciales inv?lidas" });
    const token = (0, auth_1.signToken)({ sub: user.id, username: user.username, role: user.role });
    return res.json({ token, user: { id: user.id, username: user.username, role: user.role } });
});
// Registro restringido: solo con c?digo del ministerio
app.post("/auth/register", (req, res) => {
    const parsed = auth_1.registerBodySchema.safeParse(req.body);
    if (!parsed.success) {
        const msg = parsed.error.errors.map((e) => e.message).join("; ") || "Datos inv?lidos";
        return res.status(400).json({ error: msg });
    }
    if (!(0, auth_1.validateMinisterioCode)(parsed.data.ministry_code)) {
        return res.status(403).json({ error: "C?digo de ministerio inv?lido. Solo personal autorizado puede registrarse." });
    }
    const existing = (0, auth_1.findUserByUsername)(parsed.data.username);
    if (existing)
        return res.status(400).json({ error: "Ese usuario ya existe. Elige otro." });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare(`INSERT INTO users (id, username, password_hash, role, created_at)
     VALUES (?, ?, ?, ?, ?)`).run(id, parsed.data.username, (0, auth_1.hashPassword)(parsed.data.password), parsed.data.role, now);
    const token = (0, auth_1.signToken)({
        sub: id,
        username: parsed.data.username,
        role: parsed.data.role,
    });
    return res.status(201).json({
        token,
        user: { id, username: parsed.data.username, role: parsed.data.role },
    });
});
app.get("/me", middleware_1.authRequired, (req, res) => {
    return res.json({ user: req.user });
});
// Care levels (niveles de atenci?n)
app.get("/care-levels", middleware_1.authRequired, (_req, res) => {
    const rows = db_1.db
        .prepare("SELECT id, name, code, created_at FROM care_levels ORDER BY code")
        .all();
    return res.json({ items: rows });
});
// Indicators
const indicatorCreateSchema = zod_1.z.object({
    name: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
    unit: zod_1.z.string().optional().nullable(),
    target: zod_1.z.number().optional().nullable(),
    active: zod_1.z.boolean().optional(),
    category: zod_1.z
        .enum(["infecciones_respiratorias", "dengue", "inmunizacion", "satisfaccion", "otro"])
        .optional()
        .nullable(),
    care_level_id: zod_1.z.string().uuid().optional().nullable(),
});
app.get("/indicators", middleware_1.authRequired, (req, res) => {
    const category = req.query.category;
    const careLevelId = req.query.care_level_id;
    let sql = `SELECT id, name, description, unit, target, active, category, care_level_id, created_at
             FROM indicators WHERE 1=1`;
    const params = [];
    if (category) {
        sql += " AND category = ?";
        params.push(category);
    }
    if (careLevelId) {
        sql += " AND (care_level_id = ? OR care_level_id IS NULL)";
        params.push(careLevelId);
    }
    sql += " ORDER BY created_at DESC";
    const rows = db_1.db.prepare(sql).all(...params);
    return res.json({ items: rows.map((r) => ({ ...r, active: r.active === 1 })) });
});
app.post("/indicators", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = indicatorCreateSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare(`INSERT INTO indicators (id, name, description, unit, target, active, category, care_level_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, parsed.data.name, parsed.data.description ?? null, parsed.data.unit ?? null, parsed.data.target ?? null, parsed.data.active === false ? 0 : 1, parsed.data.category ?? null, parsed.data.care_level_id ?? null, now);
    return res.status(201).json({ id });
});
app.put("/indicators/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = indicatorCreateSchema.partial().safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const { id } = req.params;
    const existing = db_1.db.prepare("SELECT id FROM indicators WHERE id = ?").get(id);
    if (!existing)
        return res.status(404).json({ error: "No encontrado" });
    const patch = parsed.data;
    db_1.db.prepare(`UPDATE indicators
     SET name = COALESCE(?, name),
         description = COALESCE(?, description),
         unit = COALESCE(?, unit),
         target = COALESCE(?, target),
         active = COALESCE(?, active),
         category = COALESCE(?, category),
         care_level_id = COALESCE(?, care_level_id)
     WHERE id = ?`).run(patch.name ?? null, patch.description ?? null, patch.unit ?? null, patch.target ?? null, typeof patch.active === "boolean" ? (patch.active ? 1 : 0) : null, patch.category ?? null, patch.care_level_id ?? null, id);
    return res.json({ ok: true });
});
app.delete("/indicators/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin"]), (req, res) => {
    const { id } = req.params;
    db_1.db.prepare("DELETE FROM indicators WHERE id = ?").run(id);
    db_1.db.prepare("DELETE FROM indicator_readings WHERE indicator_id = ?").run(id);
    db_1.db.prepare("DELETE FROM goals WHERE indicator_id = ?").run(id);
    return res.json({ ok: true });
});
// Indicator readings (lecturas para monitoreo en tiempo real)
const readingSchema = zod_1.z.object({
    indicator_id: zod_1.z.string().uuid(),
    care_level_id: zod_1.z.string().uuid().optional().nullable(),
    value: zod_1.z.number(),
    period_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
app.get("/indicators/:id/readings", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const limit = Math.min(Number(req.query.limit) || 24, 120);
    const rows = db_1.db
        .prepare(`SELECT id, indicator_id, care_level_id, value, period_date, created_at
       FROM indicator_readings WHERE indicator_id = ? ORDER BY period_date DESC LIMIT ?`)
        .all(id, limit);
    return res.json({ items: rows });
});
app.post("/readings", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = readingSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare(`INSERT INTO indicator_readings (id, indicator_id, care_level_id, value, period_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`).run(id, parsed.data.indicator_id, parsed.data.care_level_id ?? null, parsed.data.value, parsed.data.period_date, now);
    return res.status(201).json({ id });
});
// Goals and alerts (metas y alertas tempranas)
const goalSchema = zod_1.z.object({
    indicator_id: zod_1.z.string().uuid(),
    care_level_id: zod_1.z.string().uuid().optional().nullable(),
    target_value: zod_1.z.number(),
    alert_below: zod_1.z.number().optional().nullable(),
    alert_above: zod_1.z.number().optional().nullable(),
    year: zod_1.z.number().int().min(2020).max(2040),
});
app.get("/goals", middleware_1.authRequired, (req, res) => {
    const indicatorId = req.query.indicator_id;
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();
    let sql = "SELECT * FROM goals WHERE year = ?";
    const params = [year];
    if (indicatorId) {
        sql += " AND indicator_id = ?";
        params.push(indicatorId);
    }
    sql += " ORDER BY created_at DESC";
    const rows = db_1.db.prepare(sql).all(...params);
    return res.json({ items: rows });
});
app.post("/goals", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = goalSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare(`INSERT INTO goals (id, indicator_id, care_level_id, target_value, alert_below, alert_above, year, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, parsed.data.indicator_id, parsed.data.care_level_id ?? null, parsed.data.target_value, parsed.data.alert_below ?? null, parsed.data.alert_above ?? null, parsed.data.year, now);
    return res.status(201).json({ id });
});
app.put("/goals/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = goalSchema.partial().safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const { id } = req.params;
    const existing = db_1.db.prepare("SELECT id FROM goals WHERE id = ?").get(id);
    if (!existing)
        return res.status(404).json({ error: "No encontrado" });
    const patch = parsed.data;
    db_1.db.prepare(`UPDATE goals SET
       target_value = COALESCE(?, target_value),
       alert_below = COALESCE(?, alert_below),
       alert_above = COALESCE(?, alert_above),
       year = COALESCE(?, year)
     WHERE id = ?`).run(patch.target_value ?? null, patch.alert_below ?? null, patch.alert_above ?? null, patch.year ?? null, id);
    return res.json({ ok: true });
});
app.delete("/goals/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    db_1.db.prepare("DELETE FROM goals WHERE id = ?").run(req.params.id);
    return res.json({ ok: true });
});
// Scheduled audits (programaci?n de auditor?as / supervisi?n)
const auditSchema = zod_1.z.object({
    title: zod_1.z.string().min(1),
    care_level_id: zod_1.z.string().uuid().optional().nullable(),
    scheduled_at: zod_1.z.string().min(1),
    status: zod_1.z.enum(["programada", "realizada", "cancelada"]).default("programada"),
    type: zod_1.z
        .enum(["auditoria", "supervision", "visita", "medicion", "seguimiento"])
        .default("visita"),
});
app.get("/scheduled-audits", middleware_1.authRequired, (req, res) => {
    const from = req.query.from || new Date().toISOString().slice(0, 10);
    const to = req.query.to || "";
    let sql = `SELECT id, title, care_level_id, scheduled_at, status, type, created_at
             FROM scheduled_audits WHERE date(scheduled_at) >= date(?)`;
    const params = [from];
    if (to) {
        sql += " AND date(scheduled_at) <= date(?)";
        params.push(to);
    }
    sql += " ORDER BY scheduled_at ASC";
    const rows = db_1.db.prepare(sql).all(...params);
    return res.json({ items: rows });
});
app.post("/scheduled-audits", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = auditSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare(`INSERT INTO scheduled_audits (id, title, care_level_id, scheduled_at, status, type, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, parsed.data.title, parsed.data.care_level_id ?? null, parsed.data.scheduled_at, parsed.data.status, parsed.data.type, now);
    const notifId = (0, node_crypto_1.randomUUID)();
    const scheduledDate = new Date(parsed.data.scheduled_at).toLocaleDateString("es", { dateStyle: "short" });
    db_1.db.prepare("INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)").run(notifId, "Nueva actividad programada", `${parsed.data.title} — ${scheduledDate}`, "info", "/programacion", now);
    return res.status(201).json({ id });
});
app.put("/scheduled-audits/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = auditSchema.partial().safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const { id } = req.params;
    const existingRow = db_1.db.prepare("SELECT title FROM scheduled_audits WHERE id = ?").get(id);
    if (!existingRow)
        return res.status(404).json({ error: "No encontrado" });
    const patch = parsed.data;
    db_1.db.prepare(`UPDATE scheduled_audits SET
       title = COALESCE(?, title),
       care_level_id = COALESCE(?, care_level_id),
       scheduled_at = COALESCE(?, scheduled_at),
       status = COALESCE(?, status),
       type = COALESCE(?, type)
     WHERE id = ?`).run(patch.title ?? null, patch.care_level_id ?? null, patch.scheduled_at ?? null, patch.status ?? null, patch.type ?? null, id);
    if (patch.status === "realizada" && existingRow) {
        const notifId = (0, node_crypto_1.randomUUID)();
        const now = new Date().toISOString();
        db_1.db.prepare("INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)").run(notifId, "Actividad completada", existingRow.title, "success", "/programacion", now);
    }
    return res.json({ ok: true });
});
app.delete("/scheduled-audits/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    db_1.db.prepare("DELETE FROM scheduled_audits WHERE id = ?").run(req.params.id);
    return res.json({ ok: true });
});
app.get("/notifications", middleware_1.authRequired, (req, res) => {
    const unreadOnly = req.query.unread_only === "1";
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const sql = unreadOnly
        ? "SELECT id, title, message, type, link, read, created_at FROM notifications WHERE read = 0 ORDER BY created_at DESC LIMIT ?"
        : "SELECT id, title, message, type, link, read, created_at FROM notifications ORDER BY created_at DESC LIMIT ?";
    const rows = db_1.db.prepare(sql).all(limit);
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
app.post("/notifications", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const body = req.body;
    if (!body.title || typeof body.title !== "string")
        return res.status(400).json({ error: "title requerido" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    const type = ["info", "success", "warning"].includes(body.type ?? "") ? body.type : "info";
    db_1.db.prepare("INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)").run(id, body.title, body.message ?? null, type, body.link ?? null, now);
    return res.status(201).json({ id, created_at: now });
});
app.patch("/notifications/:id/read", middleware_1.authRequired, (req, res) => {
    const r = db_1.db.prepare("UPDATE notifications SET read = 1 WHERE id = ?").run(req.params.id);
    if (r.changes === 0)
        return res.status(404).json({ error: "No encontrada" });
    return res.json({ ok: true });
});
app.post("/notifications/read-all", middleware_1.authRequired, (req, res) => {
    db_1.db.prepare("UPDATE notifications SET read = 1 WHERE read = 0").run();
    return res.json({ ok: true });
});
function pushNotification(title, message, type, link) {
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare("INSERT INTO notifications (id, title, message, type, link, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)").run(id, title, message ?? null, type, link ?? null, now);
}
// Dashboard: summary + alerts (for real-time monitoring)
app.get("/dashboard/summary", middleware_1.authRequired, (_req, res) => {
    const indicators = db_1.db.prepare("SELECT COUNT(*) as c FROM indicators WHERE active = 1").get();
    const standardsCount = db_1.db.prepare("SELECT COUNT(*) as c FROM standards").get();
    const surveysCount = db_1.db.prepare("SELECT COUNT(*) as c FROM surveys").get();
    const auditsProgramadas = db_1.db
        .prepare("SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada' AND date(scheduled_at) >= date('now')")
        .get();
    const auditsTodayRows = db_1.db
        .prepare(`SELECT id, title, care_level_id, scheduled_at, status, type FROM scheduled_audits
       WHERE status = 'programada' AND date(scheduled_at) = date('now') ORDER BY scheduled_at ASC`)
        .all();
    const audits_today = auditsTodayRows.map((r) => ({
        id: r.id,
        title: r.title,
        care_level_id: r.care_level_id,
        scheduled_at: r.scheduled_at,
        status: r.status,
        type: r.type,
    }));
    const year = new Date().getFullYear();
    const goalsRows = db_1.db.prepare("SELECT * FROM goals WHERE year = ?").all(year);
    const readingsLatest = db_1.db
        .prepare(`SELECT r.indicator_id, r.care_level_id, r.value, r.period_date
       FROM indicator_readings r
       INNER JOIN (SELECT indicator_id, care_level_id, MAX(period_date) as md
                  FROM indicator_readings GROUP BY indicator_id, care_level_id) t
       ON r.indicator_id = t.indicator_id AND (r.care_level_id IS NULL AND t.care_level_id IS NULL OR r.care_level_id = t.care_level_id)
       AND r.period_date = t.md`)
        .all();
    const key = (i, c) => `${i}:${c ?? "nacional"}`;
    const valueByIndicator = new Map(readingsLatest.map((r) => [key(r.indicator_id, r.care_level_id), { value: r.value, period_date: r.period_date }]));
    const alerts = [];
    for (const g of goalsRows) {
        const cur = valueByIndicator.get(key(g.indicator_id, g.care_level_id));
        if (cur == null)
            continue;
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
const standardSchema = zod_1.z.object({
    name: zod_1.z.string().min(1),
    code: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
});
app.get("/standards", middleware_1.authRequired, (_req, res) => {
    const rows = db_1.db.prepare("SELECT id, name, code, description, created_at FROM standards ORDER BY COALESCE(sort_order, 999), code").all();
    return res.json({ items: rows });
});
app.post("/standards", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = standardSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare("INSERT INTO standards (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(id, parsed.data.name, parsed.data.code, parsed.data.description ?? null, now);
    pushNotification("Nuevo estándar creado", parsed.data.name, "info", "/estandares");
    return res.status(201).json({ id });
});
app.put("/standards/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = standardSchema.partial().safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const { id } = req.params;
    const existing = db_1.db.prepare("SELECT id FROM standards WHERE id = ?").get(id);
    if (!existing)
        return res.status(404).json({ error: "No encontrado" });
    const p = parsed.data;
    db_1.db.prepare("UPDATE standards SET name = COALESCE(?, name), code = COALESCE(?, code), description = COALESCE(?, description) WHERE id = ?")
        .run(p.name ?? null, p.code ?? null, p.description ?? null, id);
    return res.json({ ok: true });
});
app.delete("/standards/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin"]), (req, res) => {
    const { id } = req.params;
    db_1.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(id);
    db_1.db.prepare("DELETE FROM standards WHERE id = ?").run(id);
    return res.json({ ok: true });
});
// Standard criteria (criterios por est?ndar)
const criterionSchema = zod_1.z.object({
    standard_id: zod_1.z.string().uuid(),
    name: zod_1.z.string().min(1),
    code: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
    medio_verificacion: zod_1.z.string().optional().nullable(),
    sort_order: zod_1.z.number().int().optional(),
});
app.get("/standards/:id/criteria", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const rows = db_1.db.prepare("SELECT id, standard_id, name, code, description, medio_verificacion, sort_order, created_at FROM standard_criteria WHERE standard_id = ? ORDER BY sort_order, code")
        .all(id);
    return res.json({ items: rows });
});
app.post("/standards/:id/criteria", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = criterionSchema.safeParse({ ...req.body, standard_id: req.params.id });
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    const order = parsed.data.sort_order ?? 0;
    db_1.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, req.params.id, parsed.data.name, parsed.data.code, parsed.data.description ?? null, parsed.data.medio_verificacion ?? null, order, now);
    const std = db_1.db.prepare("SELECT name FROM standards WHERE id = ?").get(req.params.id);
    pushNotification("Nuevo criterio en estándar", `${parsed.data.name} · ${std?.name ?? ""}`, "info", "/estandares");
    return res.status(201).json({ id });
});
app.put("/standards/:standardId/criteria/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = criterionSchema.partial().safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const { id } = req.params;
    const existing = db_1.db.prepare("SELECT id FROM standard_criteria WHERE id = ?").get(id);
    if (!existing)
        return res.status(404).json({ error: "No encontrado" });
    const p = parsed.data;
    db_1.db.prepare("UPDATE standard_criteria SET name = COALESCE(?, name), code = COALESCE(?, code), description = COALESCE(?, description), medio_verificacion = COALESCE(?, medio_verificacion), sort_order = COALESCE(?, sort_order) WHERE id = ?")
        .run(p.name ?? null, p.code ?? null, p.description ?? null, p.medio_verificacion ?? null, p.sort_order ?? null, id);
    return res.json({ ok: true });
});
app.delete("/standards/:standardId/criteria/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin"]), (req, res) => {
    db_1.db.prepare("DELETE FROM standard_criteria WHERE id = ?").run(req.params.id);
    return res.json({ ok: true });
});
// Hallazgos (findings) por criterio - calificación con 3 observaciones como Excel
const standardFindingSchema = zod_1.z.object({
    criterion_id: zod_1.z.string().uuid(),
    evaluation_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    care_level_id: zod_1.z.union([zod_1.z.string().uuid(), zod_1.z.literal("")]).optional().nullable(),
    /** Nombre(s) de quien(es) realiza(n) la medición; distingue visitas misma fecha/centro */
    evaluator_label: zod_1.z.string().max(200).optional().nullable(),
    cumple: zod_1.z.union([zod_1.z.literal(0), zod_1.z.literal(1)]).optional(),
    cumple_1: zod_1.z.union([zod_1.z.literal(0), zod_1.z.literal(1), zod_1.z.literal(2)]).optional().nullable(),
    cumple_2: zod_1.z.union([zod_1.z.literal(0), zod_1.z.literal(1), zod_1.z.literal(2)]).optional().nullable(),
    cumple_3: zod_1.z.union([zod_1.z.literal(0), zod_1.z.literal(1), zod_1.z.literal(2)]).optional().nullable(),
    observacion_1: zod_1.z.union([zod_1.z.literal(0), zod_1.z.literal(1), zod_1.z.literal(2)]).optional().nullable(),
    observacion_2: zod_1.z.union([zod_1.z.literal(0), zod_1.z.literal(1), zod_1.z.literal(2)]).optional().nullable(),
    observacion_3: zod_1.z.union([zod_1.z.literal(0), zod_1.z.literal(1), zod_1.z.literal(2)]).optional().nullable(),
    observation: zod_1.z.string().optional().nullable(),
});
app.post("/standard-findings", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    try {
        const parsed = standardFindingSchema.safeParse(req.body);
        if (!parsed.success)
            return res.status(400).json({ error: "Datos inv?lidos" });
        const { criterion_id, evaluation_date, care_level_id, evaluator_label: evalLabelRaw, cumple, cumple_1, cumple_2, cumple_3, observacion_1: obs1In, observacion_2: obs2In, observacion_3: obs3In, observation, } = parsed.data;
        const c1 = cumple_1 ?? cumple ?? null;
        const c2 = cumple_2 ?? null;
        const c3 = cumple_3 ?? null;
        // `cumple` legado mantiene compatibilidad (solo 0/1). El valor 2 = "No aplica" no entra al cálculo legado.
        const slotsLegacy = [c1, c2, c3, obs1In ?? null, obs2In ?? null, obs3In ?? null];
        const firstBinary = slotsLegacy.find((v) => v === 0 || v === 1);
        const legacyCumple = (firstBinary ?? (cumple === 1 ? 1 : 0));
        const careLevel = care_level_id && care_level_id !== "" ? care_level_id : "";
        const hasEv = standardFindingsHasEvaluatorLabel();
        const evalLabel = hasEv ? normalizeEvaluatorLabel(evalLabelRaw) : "";
        const criterion = db_1.db.prepare("SELECT id, standard_id FROM standard_criteria WHERE id = ?").get(criterion_id);
        if (!criterion)
            return res.status(404).json({ error: "Criterio no encontrado" });
        const now = new Date().toISOString();
        const userId = req.user?.id ?? null;
        const hasCareLevel = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
        const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
        let existing;
        if (careLevelExists) {
            if (careLevel) {
                existing = hasEv
                    ? db_1.db
                        .prepare("SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?")
                        .get(criterion_id, evaluation_date, careLevel, evalLabel)
                    : db_1.db
                        .prepare("SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND care_level_id = ?")
                        .get(criterion_id, evaluation_date, careLevel);
            }
            else {
                existing = hasEv
                    ? db_1.db
                        .prepare("SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?")
                        .get(criterion_id, evaluation_date, evalLabel)
                    : db_1.db
                        .prepare("SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')")
                        .get(criterion_id, evaluation_date);
            }
        }
        else {
            existing = hasEv
                ? db_1.db
                    .prepare("SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ? AND IFNULL(evaluator_label,'') = ?")
                    .get(criterion_id, evaluation_date, evalLabel)
                : db_1.db.prepare("SELECT id FROM standard_findings WHERE criterion_id = ? AND evaluation_date = ?").get(criterion_id, evaluation_date);
        }
        const sfCols = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
        const hasCumple123 = sfCols.some((c) => c.name === "cumple_1");
        const hasObs123 = sfCols.some((c) => c.name === "observacion_1");
        let o1 = obs1In ?? null;
        let o2 = obs2In ?? null;
        let o3 = obs3In ?? null;
        if (existing && hasObs123) {
            const prev = db_1.db.prepare("SELECT observacion_1, observacion_2, observacion_3 FROM standard_findings WHERE id = ?").get(existing.id);
            if (obs1In === undefined)
                o1 = prev.observacion_1;
            if (obs2In === undefined)
                o2 = prev.observacion_2;
            if (obs3In === undefined)
                o3 = prev.observacion_3;
        }
        if (existing) {
            if (hasCumple123 && hasObs123) {
                db_1.db.prepare("UPDATE standard_findings SET cumple = ?, cumple_1 = ?, cumple_2 = ?, cumple_3 = ?, observacion_1 = ?, observacion_2 = ?, observacion_3 = ?, observation = ? WHERE id = ?").run(legacyCumple, c1, c2, c3, o1, o2, o3, observation ?? null, existing.id);
            }
            else if (hasCumple123) {
                db_1.db.prepare("UPDATE standard_findings SET cumple = ?, cumple_1 = ?, cumple_2 = ?, cumple_3 = ?, observation = ? WHERE id = ?").run(legacyCumple, c1, c2, c3, observation ?? null, existing.id);
            }
            else {
                db_1.db.prepare("UPDATE standard_findings SET cumple = ?, observation = ? WHERE id = ?").run(legacyCumple, observation ?? null, existing.id);
            }
            return res.json({ id: existing.id, updated: true });
        }
        const id = (0, node_crypto_1.randomUUID)();
        const o1Ins = obs1In ?? null;
        const o2Ins = obs2In ?? null;
        const o3Ins = obs3In ?? null;
        const evIns = hasEv ? evalLabel : null;
        if (careLevelExists) {
            if (hasEv) {
                if (hasCumple123 && hasObs123) {
                    db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, careLevel || null, evIns, legacyCumple, c1, c2, c3, o1Ins, o2Ins, o3Ins, observation ?? null, userId, now);
                }
                else if (hasCumple123) {
                    db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, careLevel || null, evIns, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
                }
                else {
                    db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, evaluator_label, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, careLevel || null, evIns, legacyCumple, observation ?? null, userId, now);
                }
            }
            else if (hasCumple123 && hasObs123) {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, careLevel || null, legacyCumple, c1, c2, c3, o1Ins, o2Ins, o3Ins, observation ?? null, userId, now);
            }
            else if (hasCumple123) {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, careLevel || null, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
            }
            else {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, care_level_id, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, careLevel || null, legacyCumple, observation ?? null, userId, now);
            }
        }
        else if (hasEv) {
            if (hasCumple123 && hasObs123) {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, evIns, legacyCumple, c1, c2, c3, o1Ins, o2Ins, o3Ins, observation ?? null, userId, now);
            }
            else if (hasCumple123) {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, evIns, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
            }
            else {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, evaluator_label, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, evIns, legacyCumple, observation ?? null, userId, now);
            }
        }
        else {
            if (hasCumple123 && hasObs123) {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, legacyCumple, c1, c2, c3, o1Ins, o2Ins, o3Ins, observation ?? null, userId, now);
            }
            else if (hasCumple123) {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, cumple, cumple_1, cumple_2, cumple_3, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, legacyCumple, c1, c2, c3, observation ?? null, userId, now);
            }
            else {
                db_1.db.prepare("INSERT INTO standard_findings (id, criterion_id, evaluation_date, cumple, observation, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, criterion_id, evaluation_date, legacyCumple, observation ?? null, userId, now);
            }
        }
        let countForVisit;
        if (hasEv) {
            if (careLevelExists) {
                if (careLevel && careLevel !== "") {
                    countForVisit = db_1.db
                        .prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?")
                        .get(evaluation_date, careLevel, evalLabel).c;
                }
                else {
                    countForVisit = db_1.db
                        .prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?")
                        .get(evaluation_date, evalLabel).c;
                }
            }
            else {
                countForVisit = db_1.db
                    .prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND IFNULL(evaluator_label,'') = ?")
                    .get(evaluation_date, evalLabel).c;
            }
        }
        else if (careLevelExists) {
            if (careLevel && careLevel !== "") {
                countForVisit = db_1.db.prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ?").get(evaluation_date, careLevel).c;
            }
            else {
                countForVisit = db_1.db.prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')").get(evaluation_date).c;
            }
        }
        else {
            countForVisit = db_1.db.prepare("SELECT COUNT(*) as c FROM standard_findings WHERE evaluation_date = ?").get(evaluation_date).c;
        }
        if (countForVisit === 1) {
            const careName = careLevel && careLevelExists
                ? db_1.db.prepare("SELECT name FROM care_levels WHERE id = ?").get(careLevel)?.name ?? "Centro"
                : "Sin especificar";
            const who = evalLabel ? ` · ${evalLabel}` : "";
            pushNotification("Nueva medición de estándares", `${evaluation_date} · ${careName}${who}`, "info", "/mediciones-guardadas");
        }
        return res.status(201).json({ id });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // eslint-disable-next-line no-console
        console.error("POST /standard-findings error:", msg);
        return res.status(500).json({ error: "Error al guardar", detail: msg });
    }
});
// Historial de cumplimiento por est?ndar (para gr?ficos en vivo)
app.get("/standards/:id/compliance-history", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const limit = Math.min(Number(req.query.limit) || 24, 120);
    const rows = db_1.db
        .prepare(`SELECT sf.evaluation_date,
        COUNT(*) as total,
        SUM(sf.cumple) as cumple
       FROM standard_findings sf
       JOIN standard_criteria sc ON sc.id = sf.criterion_id
       WHERE sc.standard_id = ?
       GROUP BY sf.evaluation_date
       ORDER BY sf.evaluation_date DESC
       LIMIT ?`)
        .all(id, limit);
    const items = rows.map((r) => ({
        evaluation_date: r.evaluation_date,
        total: r.total,
        cumple: r.cumple,
        compliance_pct: r.total > 0 ? Math.round((r.cumple / r.total) * 1000) / 10 : 0,
    }));
    return res.json({ items });
});
// Todas las visitas (fecha + centro) - para listar mediciones guardadas
app.get("/visits", middleware_1.authRequired, (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 80, 200);
    const hasCareLevel = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
    const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
    const hasEv = standardFindingsHasEvaluatorLabel();
    let rows;
    if (careLevelExists && hasEv) {
        rows = db_1.db
            .prepare(`SELECT DISTINCT evaluation_date,
          CASE WHEN care_level_id IS NULL OR care_level_id = '' THEN NULL ELSE care_level_id END as care_level_id,
          IFNULL(evaluator_label, '') as evaluator_label
         FROM standard_findings
         ORDER BY evaluation_date DESC, care_level_id, evaluator_label
         LIMIT ?`)
            .all(limit);
    }
    else if (careLevelExists) {
        rows = db_1.db
            .prepare(`SELECT DISTINCT evaluation_date,
          CASE WHEN care_level_id IS NULL OR care_level_id = '' THEN NULL ELSE care_level_id END as care_level_id,
          '' as evaluator_label
         FROM standard_findings
         ORDER BY evaluation_date DESC, care_level_id
         LIMIT ?`)
            .all(limit);
    }
    else {
        rows = db_1.db
            .prepare(`SELECT DISTINCT evaluation_date, NULL as care_level_id, '' as evaluator_label FROM standard_findings
         ORDER BY evaluation_date DESC LIMIT ?`)
            .all(limit);
    }
    const careLevelRows = db_1.db.prepare("SELECT id, name FROM care_levels").all();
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
app.get("/visits-summary", middleware_1.authRequired, (req, res) => {
    const care_level_id = req.query.care_level_id;
    const limit = Math.min(Number(req.query.limit) || 100, 200);
    const hasCareLevel = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
    const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
    const hasEv = standardFindingsHasEvaluatorLabel();
    let rows;
    if (careLevelExists && hasEv) {
        const filterByCenter = care_level_id && care_level_id !== "";
        const careFilter = filterByCenter ? "AND sf.care_level_id = ?" : "";
        const params = filterByCenter ? [care_level_id, limit] : [limit];
        rows = db_1.db
            .prepare(`SELECT sf.evaluation_date,
          CASE WHEN sf.care_level_id IS NULL OR sf.care_level_id = '' THEN NULL ELSE sf.care_level_id END as care_level_id,
          IFNULL(sf.evaluator_label, '') as evaluator_label,
          COUNT(*) as total,
          SUM(CASE WHEN sf.cumple = 1 THEN 1 ELSE 0 END) as cumple
         FROM standard_findings sf
         WHERE 1=1 ${careFilter}
         GROUP BY sf.evaluation_date, sf.care_level_id, sf.evaluator_label
         ORDER BY sf.evaluation_date DESC
         LIMIT ?`)
            .all(...params);
    }
    else if (careLevelExists) {
        const filterByCenter = care_level_id && care_level_id !== "";
        const careFilter = filterByCenter ? "AND sf.care_level_id = ?" : "";
        const params = filterByCenter ? [care_level_id, limit] : [limit];
        rows = db_1.db
            .prepare(`SELECT sf.evaluation_date,
          CASE WHEN sf.care_level_id IS NULL OR sf.care_level_id = '' THEN NULL ELSE sf.care_level_id END as care_level_id,
          '' as evaluator_label,
          COUNT(*) as total,
          SUM(CASE WHEN sf.cumple = 1 THEN 1 ELSE 0 END) as cumple
         FROM standard_findings sf
         WHERE 1=1 ${careFilter}
         GROUP BY sf.evaluation_date, sf.care_level_id
         ORDER BY sf.evaluation_date DESC
         LIMIT ?`)
            .all(...params);
    }
    else {
        rows = db_1.db
            .prepare(`SELECT evaluation_date, NULL as care_level_id, '' as evaluator_label, COUNT(*) as total, SUM(CASE WHEN cumple = 1 THEN 1 ELSE 0 END) as cumple
         FROM standard_findings GROUP BY evaluation_date ORDER BY evaluation_date DESC LIMIT ?`)
            .all(limit);
    }
    const careLevelRows = db_1.db.prepare("SELECT id, name FROM care_levels").all();
    const careByName = new Map(careLevelRows.map((r) => [r.id, r.name]));
    const totalCriteriaRow = db_1.db.prepare("SELECT COUNT(*) as c FROM standard_criteria").get();
    const totalCriteria = totalCriteriaRow.c;
    const items = rows.map((r) => ({
        evaluation_date: r.evaluation_date,
        care_level_id: r.care_level_id,
        care_level_name: r.care_level_id ? careByName.get(r.care_level_id) ?? "Sin especificar" : "Sin especificar lugar",
        evaluator_label: r.evaluator_label || "",
        total: r.total,
        cumple: r.cumple,
        compliance_pct: totalCriteria > 0 ? Math.round((r.total / totalCriteria) * 1000) / 10 : 0,
    }));
    return res.json({ items });
});
// Datos completos de una visita: est?ndares con criterios y hallazgos
app.get("/visit-data", middleware_1.authRequired, (req, res) => {
    const evaluation_date = req.query.evaluation_date;
    const care_level_id = req.query.care_level_id;
    if (!evaluation_date || !/^\d{4}-\d{2}-\d{2}$/.test(evaluation_date)) {
        return res.status(400).json({ error: "evaluation_date (YYYY-MM-DD) requerido" });
    }
    const standards = db_1.db.prepare("SELECT id, name, code FROM standards ORDER BY COALESCE(sort_order, 999), code").all();
    const hasCareLevel = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
    const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
    const criteriaByStd = new Map();
    const critCols = db_1.db.prepare("PRAGMA table_info(standard_criteria)").all();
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
        const crit = db_1.db.prepare(`SELECT ${critSelect} FROM standard_criteria WHERE standard_id = ? ORDER BY sort_order, code`).all(s.id);
        criteriaByStd.set(s.id, crit);
    }
    const sfCols = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
    const hasCumple123 = sfCols.some((c) => c.name === "cumple_1");
    const hasObs123 = sfCols.some((c) => c.name === "observacion_1");
    const findingsSelect = hasCumple123 && hasObs123
        ? "criterion_id, cumple, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, observation"
        : hasCumple123
            ? "criterion_id, cumple, cumple_1, cumple_2, cumple_3, NULL as observacion_1, NULL as observacion_2, NULL as observacion_3, observation"
            : "criterion_id, cumple, NULL as cumple_1, NULL as cumple_2, NULL as cumple_3, NULL as observacion_1, NULL as observacion_2, NULL as observacion_3, observation";
    const hasEvVisit = standardFindingsHasEvaluatorLabel();
    const evalLabelVisit = hasEvVisit ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
    let findingsRows;
    if (careLevelExists) {
        if (care_level_id && care_level_id !== "") {
            findingsRows = hasEvVisit
                ? db_1.db
                    .prepare(`SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?`)
                    .all(evaluation_date, care_level_id, evalLabelVisit)
                : db_1.db
                    .prepare(`SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ?`)
                    .all(evaluation_date, care_level_id);
        }
        else {
            findingsRows = hasEvVisit
                ? db_1.db
                    .prepare(`SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?`)
                    .all(evaluation_date, evalLabelVisit)
                : db_1.db
                    .prepare(`SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')`)
                    .all(evaluation_date);
        }
    }
    else {
        findingsRows = hasEvVisit
            ? db_1.db
                .prepare(`SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ? AND IFNULL(evaluator_label,'') = ?`)
                .all(evaluation_date, evalLabelVisit)
            : db_1.db
                .prepare(`SELECT ${findingsSelect} FROM standard_findings WHERE evaluation_date = ?`)
                .all(evaluation_date);
    }
    const findingsByCriterion = new Map(findingsRows.map((f) => [
        f.criterion_id,
        {
            cumple: f.cumple,
            cumple_1: f.cumple_1,
            cumple_2: f.cumple_2,
            cumple_3: f.cumple_3,
            observacion_1: f.observacion_1,
            observacion_2: f.observacion_2,
            observacion_3: f.observacion_3,
            observation: f.observation,
        },
    ]));
    const totalCriteria = db_1.db.prepare("SELECT COUNT(*) as c FROM standard_criteria").get();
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
app.delete("/visit", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const evaluation_date = req.query.evaluation_date;
    const care_level_id = req.query.care_level_id;
    if (!evaluation_date || !/^\d{4}-\d{2}-\d{2}$/.test(evaluation_date)) {
        return res.status(400).json({ error: "evaluation_date (YYYY-MM-DD) requerido" });
    }
    const hasCareLevel = db_1.db.prepare("PRAGMA table_info(standard_findings)").all();
    const careLevelExists = hasCareLevel.some((c) => c.name === "care_level_id");
    const hasEvDel = standardFindingsHasEvaluatorLabel();
    const evalLabelDel = hasEvDel ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
    if (careLevelExists) {
        if (care_level_id && care_level_id !== "") {
            const result = hasEvDel
                ? db_1.db
                    .prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ? AND IFNULL(evaluator_label,'') = ?")
                    .run(evaluation_date, care_level_id, evalLabelDel)
                : db_1.db.prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND care_level_id = ?").run(evaluation_date, care_level_id);
            return res.json({ deleted: result.changes });
        }
        const result = hasEvDel
            ? db_1.db
                .prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '') AND IFNULL(evaluator_label,'') = ?")
                .run(evaluation_date, evalLabelDel)
            : db_1.db
                .prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND (care_level_id IS NULL OR care_level_id = '')")
                .run(evaluation_date);
        return res.json({ deleted: result.changes });
    }
    const result = hasEvDel
        ? db_1.db
            .prepare("DELETE FROM standard_findings WHERE evaluation_date = ? AND IFNULL(evaluator_label,'') = ?")
            .run(evaluation_date, evalLabelDel)
        : db_1.db.prepare("DELETE FROM standard_findings WHERE evaluation_date = ?").run(evaluation_date);
    return res.json({ deleted: result.changes });
});
// Mediciones guardadas (fecha + lugar) por est?ndar - para listar y seleccionar
app.get("/standards/:id/measurements", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const hasEvM = standardFindingsHasEvaluatorLabel();
    const wantEvFilter = hasEvM &&
        req.query.evaluator_label !== undefined &&
        String(req.query.evaluator_label).trim() !== "";
    const evalF = wantEvFilter ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
    const selEv = hasEvM ? ", IFNULL(sf.evaluator_label,'') as evaluator_label" : ", '' as evaluator_label";
    const evClause = wantEvFilter ? " AND IFNULL(sf.evaluator_label,'') = ?" : "";
    const paramsM = [id];
    if (wantEvFilter)
        paramsM.push(evalF);
    paramsM.push(limit);
    const rows = db_1.db
        .prepare(`SELECT DISTINCT sf.evaluation_date,
        CASE WHEN sf.care_level_id IS NULL OR sf.care_level_id = '' THEN NULL ELSE sf.care_level_id END as care_level_id
        ${selEv}
       FROM standard_findings sf
       JOIN standard_criteria sc ON sc.id = sf.criterion_id
       WHERE sc.standard_id = ?${evClause}
       ORDER BY sf.evaluation_date DESC
       LIMIT ?`)
        .all(...paramsM);
    const careLevelRows = db_1.db.prepare("SELECT id, name FROM care_levels").all();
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
app.get("/standards/:id/findings", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const evaluation_date = req.query.evaluation_date;
    const care_level_id = req.query.care_level_id;
    if (!evaluation_date || !/^\d{4}-\d{2}-\d{2}$/.test(evaluation_date)) {
        return res.status(400).json({ error: "evaluation_date (YYYY-MM-DD) requerido" });
    }
    const hasEvF = standardFindingsHasEvaluatorLabel();
    const evalLabelF = hasEvF ? normalizeEvaluatorLabel(req.query.evaluator_label) : "";
    const evSql = hasEvF ? " AND IFNULL(sf.evaluator_label,'') = ?" : "";
    let rows;
    if (care_level_id && care_level_id !== "") {
        rows = hasEvF
            ? db_1.db
                .prepare(`SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND sf.care_level_id = ?${evSql}
         ORDER BY sc.sort_order, sc.code`)
                .all(id, evaluation_date, care_level_id, evalLabelF)
            : db_1.db
                .prepare(`SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND sf.care_level_id = ?
         ORDER BY sc.sort_order, sc.code`)
                .all(id, evaluation_date, care_level_id);
    }
    else {
        rows = hasEvF
            ? db_1.db
                .prepare(`SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND (sf.care_level_id IS NULL OR sf.care_level_id = '')${evSql}
         ORDER BY sc.sort_order, sc.code`)
                .all(id, evaluation_date, evalLabelF)
            : db_1.db
                .prepare(`SELECT sf.id, sf.criterion_id, sf.cumple, sf.observation, sc.name as criterion_name, sc.code as criterion_code
         FROM standard_findings sf
         JOIN standard_criteria sc ON sc.id = sf.criterion_id
         WHERE sc.standard_id = ? AND sf.evaluation_date = ? AND (sf.care_level_id IS NULL OR sf.care_level_id = '')
         ORDER BY sc.sort_order, sc.code`)
                .all(id, evaluation_date);
    }
    return res.json({ items: rows });
});
// Surveys (encuestas) y mediciones por encuesta
const surveySchema = zod_1.z.object({
    name: zod_1.z.string().min(1),
    code: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
});
app.get("/surveys", middleware_1.authRequired, (_req, res) => {
    const rows = db_1.db.prepare("SELECT id, name, code, description, created_at FROM surveys ORDER BY code").all();
    return res.json({ items: rows });
});
app.post("/surveys", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = surveySchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare("INSERT INTO surveys (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(id, parsed.data.name, parsed.data.code, parsed.data.description ?? null, now);
    pushNotification("Nueva encuesta (plantilla) creada", parsed.data.name, "info", "/encuestas");
    return res.status(201).json({ id });
});
app.put("/surveys/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = surveySchema.partial().safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const { id } = req.params;
    const existing = db_1.db.prepare("SELECT id FROM surveys WHERE id = ?").get(id);
    if (!existing)
        return res.status(404).json({ error: "No encontrado" });
    const p = parsed.data;
    db_1.db.prepare("UPDATE surveys SET name = COALESCE(?, name), code = COALESCE(?, code), description = COALESCE(?, description) WHERE id = ?")
        .run(p.name ?? null, p.code ?? null, p.description ?? null, id);
    return res.json({ ok: true });
});
app.delete("/surveys/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin"]), (req, res) => {
    const { id } = req.params;
    db_1.db.prepare("DELETE FROM survey_results WHERE survey_id = ?").run(id);
    db_1.db.prepare("DELETE FROM surveys WHERE id = ?").run(id);
    return res.json({ ok: true });
});
const surveyResultSchema = zod_1.z.object({
    survey_id: zod_1.z.string().uuid(),
    period_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    value: zod_1.z.number(),
    respondents_count: zod_1.z.number().int().optional().nullable(),
});
app.get("/surveys/:id/results", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const limit = Math.min(Number(req.query.limit) || 24, 120);
    const rows = db_1.db.prepare("SELECT id, survey_id, period_date, value, respondents_count, created_at FROM survey_results WHERE survey_id = ? ORDER BY period_date DESC LIMIT ?")
        .all(id, limit);
    return res.json({ items: rows });
});
app.post("/survey-results", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = surveyResultSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    db_1.db.prepare("INSERT INTO survey_results (id, survey_id, period_date, value, respondents_count, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, parsed.data.survey_id, parsed.data.period_date, parsed.data.value, parsed.data.respondents_count ?? null, now);
    return res.status(201).json({ id });
});
const surveyResultItemSchema = zod_1.z.object({
    period_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    value: zod_1.z.number(),
    respondents_count: zod_1.z.number().int().optional().nullable(),
});
const surveyResultsBulkSchema = zod_1.z.object({
    survey_id: zod_1.z.string().uuid(),
    items: zod_1.z.array(surveyResultItemSchema).min(1).max(500),
});
// === Encuestas tipo Excel (satisfacci?n) ===
app.get("/survey-forms", middleware_1.authRequired, (_req, res) => {
    const rows = db_1.db.prepare("SELECT id, name, code, created_at FROM survey_forms ORDER BY code").all();
    return res.json({ items: rows });
});
app.get("/survey-forms/:id", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const form = db_1.db.prepare("SELECT id, name, code FROM survey_forms WHERE id = ?").get(id);
    if (!form)
        return res.status(404).json({ error: "Formulario no encontrado" });
    const questions = db_1.db.prepare("SELECT id, number, text, type, sort_order FROM survey_form_questions WHERE form_id = ? ORDER BY sort_order").all(id);
    const optionsByQ = new Map();
    for (const q of questions) {
        const opts = db_1.db.prepare("SELECT id, text, weight FROM survey_form_options WHERE question_id = ? ORDER BY sort_order").all(q.id);
        optionsByQ.set(q.id, opts);
    }
    const items = questions.map((q) => ({
        ...q,
        options: optionsByQ.get(q.id) ?? [],
    }));
    return res.json({ ...form, questions: items });
});
app.get("/survey-instances", middleware_1.authRequired, (req, res) => {
    const form_id = req.query.form_id;
    const from = req.query.from || new Date().toISOString().slice(0, 10);
    const to = req.query.to;
    const siEvList = surveyInstancesHasEvaluatorLabel();
    const evSel = siEvList ? "si.evaluator_label" : "'' as evaluator_label";
    // respondent_count = cuántos encuestados se consideraron (calculado como el max respondent_index que existe en respuestas)
    // Si no hay respuestas, será NULL.
    let sql = `SELECT si.id, si.form_id, si.evaluation_date, si.care_level_id, ${evSel}, si.created_at, ` +
        "(SELECT MAX(r.respondent_index) FROM survey_instance_responses r WHERE r.instance_id = si.id) AS respondent_count " +
        "FROM survey_instances si WHERE 1=1";
    const params = [];
    if (form_id) {
        sql += " AND si.form_id = ?";
        params.push(form_id);
    }
    sql += " AND date(si.evaluation_date) >= date(?)";
    params.push(from);
    if (to) {
        sql += " AND date(si.evaluation_date) <= date(?)";
        params.push(to);
    }
    sql += " ORDER BY si.evaluation_date DESC LIMIT 100";
    const rows = db_1.db.prepare(sql).all(...params);
    const careRows = db_1.db.prepare("SELECT id, name FROM care_levels").all();
    const careByName = new Map(careRows.map((r) => [r.id, r.name]));
    const items = rows.map((r) => ({
        ...r,
        evaluator_label: r.evaluator_label ?? "",
        respondentCount: r.respondent_count ?? 0,
        care_level_name: r.care_level_id ? careByName.get(r.care_level_id) ?? "?" : "Sin especificar",
    }));
    return res.json({ items });
});
app.post("/survey-instances", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = zod_1.z
        .object({
        form_id: zod_1.z.string().uuid(),
        evaluation_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        care_level_id: zod_1.z.string().uuid().nullable().optional(),
        evaluator_label: zod_1.z.string().max(200).optional().nullable(),
    })
        .safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const id = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    const siEvPost = surveyInstancesHasEvaluatorLabel();
    const evLab = siEvPost ? normalizeEvaluatorLabel(parsed.data.evaluator_label) : "";
    if (siEvPost) {
        db_1.db.prepare("INSERT INTO survey_instances (id, form_id, evaluation_date, care_level_id, evaluator_label, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, parsed.data.form_id, parsed.data.evaluation_date, parsed.data.care_level_id ?? null, evLab, now);
    }
    else {
        db_1.db.prepare("INSERT INTO survey_instances (id, form_id, evaluation_date, care_level_id, created_at) VALUES (?, ?, ?, ?, ?)").run(id, parsed.data.form_id, parsed.data.evaluation_date, parsed.data.care_level_id ?? null, now);
    }
    const careName = parsed.data.care_level_id
        ? db_1.db.prepare("SELECT name FROM care_levels WHERE id = ?").get(parsed.data.care_level_id)?.name ?? "Centro"
        : "Sin especificar";
    const labelNote = evLab ? ` · ${evLab}` : "";
    pushNotification("Nueva encuesta creada", `${parsed.data.evaluation_date} · ${careName}${labelNote}`, "info", "/encuestas");
    return res.status(201).json({ id });
});
app.get("/survey-instances/:id", middleware_1.authRequired, (req, res) => {
    const { id } = req.params;
    const siEvGet = surveyInstancesHasEvaluatorLabel();
    const inst = (siEvGet
        ? db_1.db.prepare("SELECT id, form_id, evaluation_date, care_level_id, evaluator_label FROM survey_instances WHERE id = ?").get(id)
        : db_1.db.prepare("SELECT id, form_id, evaluation_date, care_level_id FROM survey_instances WHERE id = ?").get(id));
    if (!inst)
        return res.status(404).json({ error: "Instancia no encontrada" });
    const formMeta = db_1.db.prepare("SELECT code FROM survey_forms WHERE id = ?").get(inst.form_id);
    const form_code = formMeta?.code ?? "";
    const evaluator_label = siEvGet ? (inst.evaluator_label ?? "") : "";
    const careLevels = db_1.db.prepare("SELECT id, name FROM care_levels").all();
    const careByName = new Map(careLevels.map((c) => [c.id, c.name]));
    const care_level_name = inst.care_level_id ? (careByName.get(inst.care_level_id) ?? "Sin especificar") : "Sin especificar";
    const questions = db_1.db.prepare("SELECT id, number, text, type, sort_order FROM survey_form_questions WHERE form_id = ? ORDER BY sort_order").all(inst.form_id);
    const optionsByQ = new Map();
    for (const q of questions) {
        const opts = db_1.db.prepare("SELECT id, text, weight FROM survey_form_options WHERE question_id = ? ORDER BY sort_order")
            .all(q.id);
        optionsByQ.set(q.id, opts);
    }
    const responses = db_1.db.prepare("SELECT respondent_index, question_id, option_id FROM survey_instance_responses WHERE instance_id = ?").all(id);
    const observations = db_1.db.prepare("SELECT respondent_index, question_id, observation_text FROM survey_response_observations WHERE instance_id = ?").all(id);
    const responseObservations = Object.fromEntries(observations.map((o) => [`${o.respondent_index}:${o.question_id}`, o.observation_text]));
    const respSet = new Set(responses.map((r) => `${r.respondent_index}:${r.question_id}:${r.option_id}`));
    const optionToQ = new Map();
    for (const q of questions) {
        for (const o of optionsByQ.get(q.id) ?? [])
            optionToQ.set(o.id, q.id);
    }
    const rows = [];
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
const saveResponsesSchema = zod_1.z.object({
    responses: zod_1.z.array(zod_1.z.object({
        respondent_index: zod_1.z.number().int().min(1),
        question_id: zod_1.z.string().uuid(),
        option_id: zod_1.z.string().uuid(),
    })).max(5000),
    observations: zod_1.z.array(zod_1.z.object({
        respondent_index: zod_1.z.number().int().min(1),
        question_id: zod_1.z.string().uuid(),
        text: zod_1.z.string().max(500),
    })).max(5000).optional(),
});
app.post("/survey-instances/:id/responses", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const { id } = req.params;
    const parsed = saveResponsesSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const existing = db_1.db.prepare("SELECT id FROM survey_instances WHERE id = ?").get(id);
    if (!existing)
        return res.status(404).json({ error: "Instancia no encontrada" });
    const now = new Date().toISOString();
    db_1.db.prepare("DELETE FROM survey_instance_responses WHERE instance_id = ?").run(id);
    db_1.db.prepare("DELETE FROM survey_response_observations WHERE instance_id = ?").run(id);
    const ins = db_1.db.prepare("INSERT INTO survey_instance_responses (id, instance_id, respondent_index, question_id, option_id, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    for (const r of parsed.data.responses) {
        ins.run((0, node_crypto_1.randomUUID)(), id, r.respondent_index, r.question_id, r.option_id, now);
    }
    const obsIns = db_1.db.prepare("INSERT OR REPLACE INTO survey_response_observations (instance_id, respondent_index, question_id, observation_text) VALUES (?, ?, ?, ?)");
    for (const o of parsed.data.observations ?? []) {
        if (o.text.trim())
            obsIns.run(id, o.respondent_index, o.question_id, o.text.trim());
    }
    return res.json({ ok: true, count: parsed.data.responses.length });
});
app.delete("/survey-instances/:id", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const { id } = req.params;
    const existing = db_1.db.prepare("SELECT id FROM survey_instances WHERE id = ?").get(id);
    if (!existing)
        return res.status(404).json({ error: "Instancia no encontrada" });
    db_1.db.prepare("DELETE FROM survey_instance_responses WHERE instance_id = ?").run(id);
    db_1.db.prepare("DELETE FROM survey_instances WHERE id = ?").run(id);
    return res.json({ ok: true });
});
app.post("/survey-form-options", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = zod_1.z.object({ question_id: zod_1.z.string().uuid(), text: zod_1.z.string().min(1) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos" });
    const q = db_1.db.prepare("SELECT id, type, number FROM survey_form_questions WHERE id = ?").get(parsed.data.question_id);
    if (!q || q.type !== "observation")
        return res.status(400).json({ error: "Solo preguntas tipo observaci?n permiten agregar opciones" });
    const baseText = parsed.data.text.trim();
    const opts = db_1.db.prepare("SELECT COUNT(*) as c FROM survey_form_options WHERE question_id = ?").get(parsed.data.question_id);
    const now = new Date().toISOString();
    const ins = db_1.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    let firstId;
    if (q.number === "11.4" || q.number === "12.12" || q.number === "13.4" || q.number === "14.4") {
        const scaleOpts = [
            { text: `${baseText} — Mal`, weight: 0 },
            { text: `${baseText} — Regular`, weight: 50 },
            { text: `${baseText} — Bien`, weight: 75 },
            { text: `${baseText} — Muy bien`, weight: 100 },
        ];
        firstId = (0, node_crypto_1.randomUUID)();
        for (let i = 0; i < scaleOpts.length; i++) {
            const id = i === 0 ? firstId : (0, node_crypto_1.randomUUID)();
            ins.run(id, parsed.data.question_id, scaleOpts[i].text, scaleOpts[i].weight, opts.c + i, now);
        }
    }
    else {
        firstId = (0, node_crypto_1.randomUUID)();
        ins.run(firstId, parsed.data.question_id, baseText, 0, opts.c, now);
    }
    return res.status(201).json({ id: firstId });
});
app.post("/survey-form-options/remove-staff", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = zod_1.z.object({
        question_id: zod_1.z.string().uuid(),
        option_ids: zod_1.z.array(zod_1.z.string().uuid()).min(1).max(10),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inválidos" });
    const { question_id, option_ids } = parsed.data;
    const q = db_1.db.prepare("SELECT id, number FROM survey_form_questions WHERE id = ?").get(question_id);
    if (!q || (q.number !== "11.4" && q.number !== "12.12" && q.number !== "13.4" && q.number !== "14.4"))
        return res.status(400).json({ error: "Solo las preguntas 11.4, 12.12, 13.4 y 14.4 permiten eliminar" });
    for (const id of option_ids) {
        db_1.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(id);
    }
    for (const id of option_ids) {
        db_1.db.prepare("DELETE FROM survey_form_options WHERE id = ?").run(id);
    }
    return res.json({ ok: true, deleted: option_ids.length });
});
app.post("/survey-results/bulk", middleware_1.authRequired, (0, middleware_1.requireRole)(["admin", "calidad"]), (req, res) => {
    const parsed = surveyResultsBulkSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: "Datos inv?lidos. Formato: { survey_id, items: [{ period_date: YYYY-MM-DD, value, respondents_count? }] }" });
    const surveyId = parsed.data.survey_id;
    const existing = db_1.db.prepare("SELECT id FROM surveys WHERE id = ?").get(surveyId);
    if (!existing)
        return res.status(404).json({ error: "Encuesta no encontrada" });
    const now = new Date().toISOString();
    const inserted = [];
    for (const row of parsed.data.items) {
        const id = (0, node_crypto_1.randomUUID)();
        db_1.db.prepare("INSERT INTO survey_results (id, survey_id, period_date, value, respondents_count, created_at) VALUES (?, ?, ?, ?, ?, ?)")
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
function isOccasionalTenPmSlot(date) {
    const seed = date.getDate() + date.getMonth() * 31 + date.getFullYear();
    return seed % 3 === 0;
}
function maybePushScheduledReminders() {
    const now = new Date();
    const h = now.getHours();
    const daytime = h >= 8 && h < 17; // 8:00–16:59 (incluye la hora de las 4pm)
    const evening = h >= 22 && h < 23 && isOccasionalTenPmSlot(now);
    if (!daytime && !evening)
        return;
    const todayCount = db_1.db.prepare("SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada' AND date(scheduled_at) = date('now')").get();
    const tomorrowCount = db_1.db.prepare("SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada' AND date(scheduled_at) = date('now', '+1 day')").get();
    const next7DaysCount = db_1.db.prepare(`SELECT COUNT(*) as c FROM scheduled_audits WHERE status = 'programada'
     AND date(scheduled_at) > date('now', '+1 day') AND date(scheduled_at) <= date('now', '+7 days')`).get();
    const totalUpcoming = todayCount.c + tomorrowCount.c + next7DaysCount.c;
    if (totalUpcoming === 0)
        return;
    const countToday = db_1.db.prepare(`SELECT COUNT(*) as c FROM notifications WHERE title LIKE 'Recordatorio:%actividades%' AND date(created_at) = date('now')`).get();
    if (daytime) {
        if (countToday.c >= 2)
            return;
        // Segundo recordatorio diurno solo después del mediodía (primero ~mañana, otro hasta las 4pm)
        if (countToday.c === 1 && h < 12)
            return;
    }
    if (evening && countToday.c >= 3)
        return;
    const lastReminder = db_1.db.prepare(`SELECT created_at FROM notifications WHERE title LIKE 'Recordatorio:%actividades%' ORDER BY created_at DESC LIMIT 1`).get();
    if (lastReminder) {
        const hoursSince = (Date.now() - new Date(lastReminder.created_at).getTime()) / (1000 * 60 * 60);
        if (hoursSince < MIN_HOURS_BETWEEN_REMINDERS)
            return;
    }
    const parts = [];
    if (todayCount.c > 0)
        parts.push(`${todayCount.c} para hoy`);
    if (tomorrowCount.c > 0)
        parts.push(`${tomorrowCount.c} para mañana`);
    if (next7DaysCount.c > 0)
        parts.push(`${next7DaysCount.c} en los próximos 7 días`);
    const msg = `${totalUpcoming} actividad(es) programada(s): ${parts.join(", ")}.`;
    pushNotification("Recordatorio: actividades programadas", msg, "info", "/programacion");
}
app.listen(port, () => {
    // eslint-disable-next-line no-console
    console.log(`API escuchando en http://localhost:${port}`);
    maybePushScheduledReminders();
    setInterval(maybePushScheduledReminders, REMINDER_POLL_MS);
});

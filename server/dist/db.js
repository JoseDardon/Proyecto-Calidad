"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.db = exports.INDICATOR_CATEGORIES = void 0;
exports.initDb = initDb;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function loadDengueCriteriaFromStandardsJson() {
    try {
        const jsonPath = node_path_1.default.join(__dirname, "..", "src", "standards_from_excel.json");
        const raw = JSON.parse(node_fs_1.default.readFileSync(jsonPath, "utf-8"));
        const list = raw.DENGUE?.criteria;
        return list?.length ? list : null;
    }
    catch {
        return null;
    }
}
exports.INDICATOR_CATEGORIES = [
    "infecciones_respiratorias",
    "dengue",
    "inmunizacion",
    "satisfaccion",
    "otro",
];
const dbPath = node_path_1.default.join(process.cwd(), "data.db");
exports.db = new better_sqlite3_1.default(dbPath);
/** Servicios de Salud DDRISS de Guatemala, Área Central (lista oficial para centro/lugar). */
const DDRISS_GUATEMALA_AREA_CENTRAL = [
    { name: "Centro de salud zona 1", code: "ddri_ac_01" },
    { name: "Centro de salud zona 3", code: "ddri_ac_02" },
    { name: "Centro de salud zona 5", code: "ddri_ac_03" },
    { name: "Centro de salud zona 6", code: "ddri_ac_04" },
    { name: "Centro de salud zona 11", code: "ddri_ac_05" },
    { name: "Centro de salud Bethania", code: "ddri_ac_06" },
    { name: "Centro de salud Centro América", code: "ddri_ac_07" },
    { name: "Centro de salud Justo Rufino Barrios", code: "ddri_ac_08" },
    { name: "Centro de salud San Rafael", code: "ddri_ac_09" },
    { name: "Centro de salud Santa Elena", code: "ddri_ac_10" },
    { name: "Clínica periférica El Amparo", code: "ddri_ac_11" },
    { name: "Clínica periférica El Paraíso", code: "ddri_ac_12" },
    { name: "Clínica especializada de Infección de Transmisión Sexual", code: "ddri_ac_13" },
    { name: "Clínica especializada Dispensario Antituberculoso", code: "ddri_ac_14" },
    { name: "Maternidad zona 13", code: "ddri_ac_15" },
    { name: "Maternidad Santa Elena", code: "ddri_ac_16" },
    { name: "Maternidad El Amparo", code: "ddri_ac_17" },
    { name: "Centro de atención permanente Canalitos", code: "ddri_ac_18" },
    { name: "Puesto de salud Sabana Arriba", code: "ddri_ac_19" },
    { name: "Puesto de salud Concepción las Lomas", code: "ddri_ac_20" },
    { name: "Centro de salud Bebedero", code: "ddri_ac_21" },
    { name: "Puesto de salud Santa Lucia los Ocotes", code: "ddri_ac_22" },
    { name: "Puesto de salud Quinta Samayoa", code: "ddri_ac_23" },
];
function seedDdriAreaCentralCareLevels() {
    const now = new Date().toISOString();
    const stmt = exports.db.prepare("INSERT INTO care_levels (id, name, code, created_at) VALUES (?, ?, ?, ?)");
    for (const f of DDRISS_GUATEMALA_AREA_CENTRAL) {
        stmt.run((0, node_crypto_1.randomUUID)(), f.name, f.code, now);
    }
}
function initDb() {
    exports.db.pragma("journal_mode = WAL");
    exports.db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','calidad','lectura')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_levels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS indicators (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      unit TEXT,
      target REAL,
      active INTEGER NOT NULL DEFAULT 1,
      category TEXT,
      care_level_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(care_level_id) REFERENCES care_levels(id)
    );

    CREATE TABLE IF NOT EXISTS indicator_readings (
      id TEXT PRIMARY KEY,
      indicator_id TEXT NOT NULL,
      care_level_id TEXT,
      value REAL NOT NULL,
      period_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(indicator_id) REFERENCES indicators(id),
      FOREIGN KEY(care_level_id) REFERENCES care_levels(id)
    );

    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      indicator_id TEXT NOT NULL,
      care_level_id TEXT,
      target_value REAL NOT NULL,
      alert_below REAL,
      alert_above REAL,
      year INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(indicator_id) REFERENCES indicators(id),
      FOREIGN KEY(care_level_id) REFERENCES care_levels(id)
    );

    CREATE TABLE IF NOT EXISTS scheduled_audits (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      care_level_id TEXT,
      scheduled_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('programada','realizada','cancelada')),
      type TEXT NOT NULL CHECK (type IN ('auditoria','supervision','visita','medicion','seguimiento')),
      created_at TEXT NOT NULL,
      FOREIGN KEY(care_level_id) REFERENCES care_levels(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT,
      type TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info','success','warning')),
      link TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS standards (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS standard_criteria (
      id TEXT PRIMARY KEY,
      standard_id TEXT NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      description TEXT,
      medio_verificacion TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY(standard_id) REFERENCES standards(id)
    );

    CREATE TABLE IF NOT EXISTS surveys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS survey_results (
      id TEXT PRIMARY KEY,
      survey_id TEXT NOT NULL,
      period_date TEXT NOT NULL,
      value REAL NOT NULL,
      respondents_count INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY(survey_id) REFERENCES surveys(id)
    );

    CREATE TABLE IF NOT EXISTS standard_findings (
      id TEXT PRIMARY KEY,
      criterion_id TEXT NOT NULL,
      evaluation_date TEXT NOT NULL,
      cumple INTEGER NOT NULL CHECK (cumple IN (0, 1)),
      observation TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(criterion_id) REFERENCES standard_criteria(id),
      UNIQUE(criterion_id, evaluation_date)
    );
  `);
    // Tabla incidents se mantiene por compatibilidad; la app ya no la usa.
    // Migración: standard_findings - add care_level_id para mediciones por lugar
    try {
        const col = exports.db.prepare("PRAGMA table_info(standard_findings)").all();
        if (!col.some((c) => c.name === "care_level_id")) {
            try {
                exports.db.exec(`
          CREATE TABLE standard_findings_new (
            id TEXT PRIMARY KEY,
            criterion_id TEXT NOT NULL,
            evaluation_date TEXT NOT NULL,
            care_level_id TEXT,
            cumple INTEGER NOT NULL CHECK (cumple IN (0, 1)),
            observation TEXT,
            created_by TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY(criterion_id) REFERENCES standard_criteria(id),
            UNIQUE(criterion_id, evaluation_date, care_level_id)
          );
          INSERT INTO standard_findings_new (id, criterion_id, evaluation_date, care_level_id, cumple, observation, created_by, created_at)
          SELECT id, criterion_id, evaluation_date, '', cumple, observation, created_by, created_at FROM standard_findings;
          DROP TABLE standard_findings;
          ALTER TABLE standard_findings_new RENAME TO standard_findings;
        `);
            }
            catch {
                exports.db.exec("ALTER TABLE standard_findings ADD COLUMN care_level_id TEXT DEFAULT ''");
            }
        }
    }
    catch {
        /* migration already applied or failed */
    }
    // Migración: scheduled_audits — permitir tipo 'visita' (calendario de visitas programadas)
    try {
        exports.db.exec("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY)");
        const mDone = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'scheduled_audits_visita_v1'").get();
        if (!mDone) {
            const tbl = exports.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='scheduled_audits'").get();
            if (tbl?.sql && !tbl.sql.includes("'visita'")) {
                exports.db.exec("BEGIN");
                exports.db.exec(`
          CREATE TABLE scheduled_audits__v2 (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            care_level_id TEXT,
            scheduled_at TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('programada','realizada','cancelada')),
            type TEXT NOT NULL CHECK (type IN ('auditoria','supervision','visita','medicion','seguimiento')),
            created_at TEXT NOT NULL,
            FOREIGN KEY(care_level_id) REFERENCES care_levels(id)
          );
        `);
                exports.db.prepare(`INSERT INTO scheduled_audits__v2 SELECT * FROM scheduled_audits`).run();
                exports.db.exec(`DROP TABLE scheduled_audits`);
                exports.db.exec(`ALTER TABLE scheduled_audits__v2 RENAME TO scheduled_audits`);
                exports.db.prepare(`INSERT OR IGNORE INTO _migrations (id) VALUES ('scheduled_audits_visita_v1')`).run();
                exports.db.exec("COMMIT");
                console.log("[db] scheduled_audits: tipo 'visita' habilitado");
            }
            else {
                exports.db.prepare(`INSERT OR IGNORE INTO _migrations (id) VALUES ('scheduled_audits_visita_v1')`).run();
            }
        }
    }
    catch (e) {
        console.warn("Migración scheduled_audits_visita_v1:", e);
        try {
            exports.db.exec("ROLLBACK");
        }
        catch {
            /* */
        }
    }
    // Migración: scheduled_audits — tipos 'medicion' y 'seguimiento' (calendario)
    try {
        exports.db.exec("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY)");
        const m2 = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'scheduled_audits_medicion_seguimiento_v1'").get();
        if (!m2) {
            const tbl = exports.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='scheduled_audits'").get();
            if (tbl?.sql && !tbl.sql.includes("'medicion'")) {
                exports.db.exec("BEGIN");
                exports.db.exec(`
          CREATE TABLE scheduled_audits__v3 (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            care_level_id TEXT,
            scheduled_at TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('programada','realizada','cancelada')),
            type TEXT NOT NULL CHECK (type IN ('auditoria','supervision','visita','medicion','seguimiento')),
            created_at TEXT NOT NULL,
            FOREIGN KEY(care_level_id) REFERENCES care_levels(id)
          );
        `);
                exports.db.prepare(`INSERT INTO scheduled_audits__v3 SELECT * FROM scheduled_audits`).run();
                exports.db.exec(`DROP TABLE scheduled_audits`);
                exports.db.exec(`ALTER TABLE scheduled_audits__v3 RENAME TO scheduled_audits`);
                exports.db.prepare(`INSERT OR IGNORE INTO _migrations (id) VALUES ('scheduled_audits_medicion_seguimiento_v1')`).run();
                exports.db.exec("COMMIT");
                console.log("[db] scheduled_audits: tipos medicion y seguimiento habilitados");
            }
            else {
                exports.db.prepare(`INSERT OR IGNORE INTO _migrations (id) VALUES ('scheduled_audits_medicion_seguimiento_v1')`).run();
            }
        }
    }
    catch (e) {
        console.warn("Migración scheduled_audits_medicion_seguimiento_v1:", e);
        try {
            exports.db.exec("ROLLBACK");
        }
        catch {
            /* */
        }
    }
    // Migrate: add category/care_level_id to indicators if columns missing
    try {
        exports.db.exec("ALTER TABLE indicators ADD COLUMN category TEXT");
    }
    catch {
        /* column exists */
    }
    try {
        exports.db.exec("ALTER TABLE indicators ADD COLUMN care_level_id TEXT");
    }
    catch {
        /* column exists */
    }
    try {
        exports.db.exec("ALTER TABLE standard_criteria ADD COLUMN medio_verificacion TEXT");
    }
    catch {
        /* column exists */
    }
    // Migración: standards - add sort_order para ordenar calificación
    try {
        const stdCols = exports.db.prepare("PRAGMA table_info(standards)").all();
        if (!stdCols.some((c) => c.name === "sort_order")) {
            exports.db.exec("ALTER TABLE standards ADD COLUMN sort_order INTEGER DEFAULT 0");
        }
    }
    catch {
        /* migration already applied */
    }
    // Migración: standard_criteria - add section_header para agrupar como en Excel
    try {
        const critCols = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        if (!critCols.some((c) => c.name === "section_header")) {
            exports.db.exec("ALTER TABLE standard_criteria ADD COLUMN section_header TEXT");
        }
    }
    catch {
        /* migration already applied */
    }
    // Migración: standard_criteria - add estandar (texto agrupador tipo "1. Toda embarazada recibe evaluación inicial...")
    try {
        const critCols = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        if (!critCols.some((c) => c.name === "estandar")) {
            exports.db.exec("ALTER TABLE standard_criteria ADD COLUMN estandar TEXT");
        }
    }
    catch {
        /* migration already applied */
    }
    // Migración: standard_findings - add cumple_1, cumple_2, cumple_3 para calificación como Excel (3 registros documentales)
    try {
        const sfCols = exports.db.prepare("PRAGMA table_info(standard_findings)").all();
        if (!sfCols.some((c) => c.name === "cumple_1")) {
            exports.db.exec("ALTER TABLE standard_findings ADD COLUMN cumple_1 INTEGER");
            exports.db.exec("ALTER TABLE standard_findings ADD COLUMN cumple_2 INTEGER");
            exports.db.exec("ALTER TABLE standard_findings ADD COLUMN cumple_3 INTEGER");
            exports.db.prepare("UPDATE standard_findings SET cumple_1 = cumple WHERE cumple IS NOT NULL").run();
        }
    }
    catch {
        /* migration already applied */
    }
    // Migración: observacion_1..3 (extramuros prenatal: criterios de evaluación Observación + Registros)
    try {
        const sfObs = exports.db.prepare("PRAGMA table_info(standard_findings)").all();
        if (!sfObs.some((c) => c.name === "observacion_1")) {
            exports.db.exec("ALTER TABLE standard_findings ADD COLUMN observacion_1 INTEGER");
            exports.db.exec("ALTER TABLE standard_findings ADD COLUMN observacion_2 INTEGER");
            exports.db.exec("ALTER TABLE standard_findings ADD COLUMN observacion_3 INTEGER");
        }
    }
    catch {
        /* migration already applied */
    }
    // Migración: evaluator_label en hallazgos (varias mediciones misma fecha/centro sin mezclar)
    try {
        const sfEvalMig = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'sf_evaluator_label_v1'").get();
        if (!sfEvalMig) {
            const sfColsEl = exports.db.prepare("PRAGMA table_info(standard_findings)").all();
            const sfNames = sfColsEl.map((c) => c.name);
            if (!sfNames.includes("evaluator_label")) {
                const hasC123 = sfNames.includes("cumple_1");
                const hasO123 = sfNames.includes("observacion_1");
                exports.db.exec(`CREATE TABLE standard_findings__el (
          id TEXT PRIMARY KEY NOT NULL,
          criterion_id TEXT NOT NULL,
          evaluation_date TEXT NOT NULL,
          care_level_id TEXT,
          evaluator_label TEXT NOT NULL DEFAULT '',
          cumple INTEGER NOT NULL CHECK (cumple IN (0, 1)),
          observation TEXT,
          cumple_1 INTEGER,
          cumple_2 INTEGER,
          cumple_3 INTEGER,
          observacion_1 INTEGER,
          observacion_2 INTEGER,
          observacion_3 INTEGER,
          created_by TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (criterion_id) REFERENCES standard_criteria(id),
          UNIQUE (criterion_id, evaluation_date, care_level_id, evaluator_label)
        );`);
                const careSel = "CASE WHEN care_level_id IS NULL OR TRIM(COALESCE(care_level_id,'')) = '' THEN '' ELSE care_level_id END";
                const c123Sel = hasC123 ? "cumple_1, cumple_2, cumple_3" : "NULL, NULL, NULL";
                const o123Sel = hasO123 ? "observacion_1, observacion_2, observacion_3" : "NULL, NULL, NULL";
                exports.db.exec(`INSERT INTO standard_findings__el (id, criterion_id, evaluation_date, care_level_id, evaluator_label, cumple, observation, cumple_1, cumple_2, cumple_3, observacion_1, observacion_2, observacion_3, created_by, created_at)
           SELECT id, criterion_id, evaluation_date, ${careSel}, '', cumple, observation, ${c123Sel}, ${o123Sel}, created_by, created_at FROM standard_findings`);
                exports.db.exec("DROP TABLE standard_findings; ALTER TABLE standard_findings__el RENAME TO standard_findings;");
                console.log("[db] standard_findings: evaluator_label + UNIQUE(criterion_id, evaluation_date, care_level_id, evaluator_label)");
            }
            exports.db.prepare("INSERT OR IGNORE INTO _migrations (id) VALUES ('sf_evaluator_label_v1')").run();
        }
    }
    catch (e) {
        console.warn("Migración sf_evaluator_label_v1:", e);
    }
    // Migración: evaluator_label en instancias de encuesta
    try {
        const siColsEl = exports.db.prepare("PRAGMA table_info(survey_instances)").all();
        if (!siColsEl.some((c) => c.name === "evaluator_label")) {
            exports.db.exec("ALTER TABLE survey_instances ADD COLUMN evaluator_label TEXT NOT NULL DEFAULT ''");
        }
    }
    catch {
        /* ya existe */
    }
    // Migración: tabla para observaciones de respuestas (ej. especificar cuando No en preguntas 17, 22, etc.)
    try {
        exports.db.exec(`
      CREATE TABLE IF NOT EXISTS survey_response_observations (
        instance_id TEXT NOT NULL,
        respondent_index INTEGER NOT NULL,
        question_id TEXT NOT NULL,
        observation_text TEXT NOT NULL,
        PRIMARY KEY (instance_id, respondent_index, question_id),
        FOREIGN KEY(instance_id) REFERENCES survey_instances(id),
        FOREIGN KEY(question_id) REFERENCES survey_form_questions(id)
      )
    `);
    }
    catch {
        /* table may already exist */
    }
    // Encuestas tipo Excel (satisfacción del usuario)
    exports.db.exec(`
    CREATE TABLE IF NOT EXISTS survey_forms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS survey_form_questions (
      id TEXT PRIMARY KEY,
      form_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      number TEXT NOT NULL,
      text TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('yes_no','scale_4','multiple_choice','demographic','observation')),
      created_at TEXT NOT NULL,
      FOREIGN KEY(form_id) REFERENCES survey_forms(id)
    );
    CREATE TABLE IF NOT EXISTS survey_form_options (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL,
      text TEXT NOT NULL,
      weight INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY(question_id) REFERENCES survey_form_questions(id)
    );
    CREATE TABLE IF NOT EXISTS survey_instances (
      id TEXT PRIMARY KEY,
      form_id TEXT NOT NULL,
      evaluation_date TEXT NOT NULL,
      care_level_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(form_id) REFERENCES survey_forms(id)
    );
    CREATE TABLE IF NOT EXISTS survey_instance_responses (
      id TEXT PRIMARY KEY,
      instance_id TEXT NOT NULL,
      respondent_index INTEGER NOT NULL,
      question_id TEXT NOT NULL,
      option_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(instance_id) REFERENCES survey_instances(id),
      FOREIGN KEY(question_id) REFERENCES survey_form_questions(id),
      FOREIGN KEY(option_id) REFERENCES survey_form_options(id)
    );
    CREATE TABLE IF NOT EXISTS survey_response_observations (
      instance_id TEXT NOT NULL,
      respondent_index INTEGER NOT NULL,
      question_id TEXT NOT NULL,
      observation_text TEXT NOT NULL,
      PRIMARY KEY (instance_id, respondent_index, question_id),
      FOREIGN KEY(instance_id) REFERENCES survey_instances(id),
      FOREIGN KEY(question_id) REFERENCES survey_form_questions(id)
    );
  `);
    // Seed encuesta de satisfacción (si no existe)
    const formCount = exports.db.prepare("SELECT COUNT(*) as c FROM survey_forms").get();
    if (formCount.c === 0) {
        const now = new Date().toISOString();
        const formId = (0, node_crypto_1.randomUUID)();
        exports.db.prepare("INSERT INTO survey_forms (id, name, code, created_at) VALUES (?, ?, ?, ?)")
            .run(formId, "Encuesta de Satisfacción del Usuario", "SATISFACCION", now);
        const questions = [
            { num: "1", text: "¿Cuando ha solicitado consulta en este centro ¿le han atendido?", type: "yes_no", options: [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }] },
            { num: "2", text: "¿Cómo le atendieron en admisión?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "3", text: "¿Cómo le atendieron en la pre clínica? (signos vitales, peso, talla)", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "4", text: "¿Cómo le atendió el medico?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "5", text: "¿Cómo le atendieron en odontología?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "6", text: "¿Cómo le atendieron en hipodermia?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "7", text: "¿Cómo le atendieron en la clínica de vacunas?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "8", text: "¿Cómo le atendió la nutricionista o educador de nutrición?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "9", text: "¿Cómo le atendió el personal de farmacia?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "10", text: "¿Cómo le atendió el personal de laboratorio?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "11.1", text: "¿Cómo le atendió el personal de apoyo? — Secretaria", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "11.2", text: "Limpieza", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "11.3", text: "Guardiana", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "11.4", text: "Otro (ingresar manualmente el nombre del personal o área)", type: "observation", options: [] },
            { num: "12.1", text: "Se visitó a otro profesional del centro, solicitó información o realizó algún otro trámite ¿Cómo le atendieron? — Rayos X", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.2", text: "Psicología", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.3", text: "Ginecología", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.4", text: "Terapia de Lenguaje", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.5", text: "Pediatría", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.6", text: "Oftalmología", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.7", text: "Tarjeta de Salud", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.8", text: "Saneamiento Ambiental", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.9", text: "Clínica de Tuberculosis", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.10", text: "Trabajo Social", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "12.11", text: "Emergencia", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "13", text: "¿Cómo considera la limpieza del centro?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "14", text: "¿Cómo le pareció el tiempo de espera para recibir la atención?", type: "scale_4", options: [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }] },
            { num: "15", text: "¿Recibió alguna orientación para su tratamiento y/o de medicamentos?", type: "yes_no", options: [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }] },
            { num: "16", text: "¿Le entregaron los medicamentos recetados?", type: "yes_no", options: [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }] },
            { num: "17", text: "¿Tuvo dificultad para comprender las instrucciones de su tratamiento y/o toma de medicamentos?", type: "yes_no", options: [{ text: "SI", weight: 0 }, { text: "NO", weight: 100 }] },
            { num: "18", text: "Si le han realizado pruebas de Laboratorio en este centro de salud ¿en cuánto tiempo le han entregado los resultados?", type: "multiple_choice", options: [{ text: "Mismo día (1 a 3 horas)", weight: 100 }, { text: "Mismo día (3 a 6 horas)", weight: 75 }, { text: "Siguiente día", weight: 50 }, { text: "Una semana", weight: 0 }] },
            { num: "19", text: "¿En el último mes ha recibido alguna plática sobre su salud y bienestar?", type: "yes_no", options: [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }] },
            { num: "20", text: "¿Le fue solicitado algún tipo de pago por el servicio brindado?", type: "yes_no", options: [{ text: "SI", weight: 0 }, { text: "NO", weight: 100 }] },
            { num: "21", text: "¿Respetaron su privacidad durante la atención?", type: "yes_no", options: [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }] },
            { num: "22", text: "¿Regresaría a esta unidad de salud para que le atiendan?", type: "yes_no", options: [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }] },
            { num: "23", text: "¿Recomendaría el servicio?", type: "yes_no", options: [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }] },
            { num: "24", text: "¿Qué cree usted que se debe mejorar en el servicio?", type: "multiple_choice", options: [{ text: "TIEMPO DE ESPERA", weight: 100 }, { text: "TRATO DEL PERSONAL", weight: 75 }, { text: "INSTALACIONES", weight: 50 }, { text: "OTROS", weight: 0 }] },
            { num: "25", text: "Edad del entrevistado (a)", type: "demographic", options: [{ text: "15-19", weight: 100 }, { text: "20-39", weight: 75 }, { text: "40-59", weight: 50 }, { text: "60+", weight: 0 }] },
            { num: "26", text: "Sexo", type: "demographic", options: [{ text: "Hombre", weight: 100 }, { text: "Mujer", weight: 0 }] },
            { num: "27", text: "Etnia del entrevistado", type: "demographic", options: [{ text: "LADINO", weight: 100 }, { text: "MAYA", weight: 75 }, { text: "XINCA", weight: 50 }, { text: "GARIFUNA", weight: 0 }] },
            { num: "28", text: "OBSERVACIONES", type: "observation", options: [] },
        ];
        const qStmt = exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
        const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
        questions.forEach((q, i) => {
            const qId = (0, node_crypto_1.randomUUID)();
            qStmt.run(qId, formId, i, q.num, q.text, q.type, now);
            q.options.forEach((opt, j) => {
                oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now);
            });
        });
    }
    // Migración: reparar preguntas 11 (recrear 11.1-11.4 en orden correcto, 11.4 abajo de 11.3)
    const satForm = exports.db.prepare("SELECT id FROM survey_forms WHERE code = 'SATISFACCION'").get();
    if (satForm) {
        const q11Ids = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND (number = '11' OR number = '11.1' OR number = '11.2' OR number = '11.3' OR number = '11.4')").all(satForm.id);
        for (const row of q11Ids) {
            const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(row.id);
            for (const o of optIds) {
                exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
            }
            exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(row.id);
            exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(row.id);
        }
        const hasQ11_1 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '11.1'").get(satForm.id);
        if (!hasQ11_1) {
            const now = new Date().toISOString();
            const scale4Opts = [
                { text: "Mal", weight: 0 },
                { text: "Regular", weight: 50 },
                { text: "Bien", weight: 75 },
                { text: "Muy bien", weight: 100 },
            ];
            const qStmt = exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
            const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
            const q11Subs = [
                { num: "11.1", text: "¿Cómo le atendió el personal de apoyo? — Secretaria", type: "scale_4", options: scale4Opts },
                { num: "11.2", text: "Limpieza", type: "scale_4", options: scale4Opts },
                { num: "11.3", text: "Guardiana", type: "scale_4", options: scale4Opts },
                { num: "11.4", text: "Otro (ingresar manualmente el nombre del personal o área)", type: "observation", options: [] },
            ];
            q11Subs.forEach((sq, i) => {
                const qId = (0, node_crypto_1.randomUUID)();
                qStmt.run(qId, satForm.id, 10 + i, sq.num, sq.text, sq.type, now);
                sq.options.forEach((opt, j) => {
                    oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now);
                });
            });
        }
        // Migración: pregunta 12 como 11 sub-preguntas (cada una calificable con Muy bien, Bien, Regular, Mal)
        const hasQ12_1 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '12.1'").get(satForm.id);
        if (!hasQ12_1) {
            const oldQ12 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '12' AND text LIKE '%Se visitó a otro profesional%'").get(satForm.id);
            if (oldQ12) {
                const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(oldQ12.id);
                for (const o of optIds) {
                    exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
                }
                exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(oldQ12.id);
                exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(oldQ12.id);
                // Desplazar preguntas después de 11.4 (sort_order >= 14) para hacer espacio a 12.1-12.11
                exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 10 WHERE form_id = ? AND sort_order >= 14").run(satForm.id);
            }
            else {
                exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 11 WHERE form_id = ? AND sort_order >= 14").run(satForm.id);
                for (let n = 26; n >= 12; n--) {
                    exports.db.prepare("UPDATE survey_form_questions SET number = ? WHERE form_id = ? AND number = ?").run(String(n + 1), satForm.id, String(n));
                }
            }
            const now = new Date().toISOString();
            const scale4Opts = [
                { text: "Mal", weight: 0 },
                { text: "Regular", weight: 50 },
                { text: "Bien", weight: 75 },
                { text: "Muy bien", weight: 100 },
            ];
            const qStmt = exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
            const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
            const subQuestions = [
                { num: "12.1", text: "Se visitó a otro profesional del centro, solicitó información o realizó algún otro trámite ¿Cómo le atendieron? — Rayos X" },
                { num: "12.2", text: "Psicología" },
                { num: "12.3", text: "Ginecología" },
                { num: "12.4", text: "Terapia de Lenguaje" },
                { num: "12.5", text: "Pediatría" },
                { num: "12.6", text: "Oftalmología" },
                { num: "12.7", text: "Tarjeta de Salud" },
                { num: "12.8", text: "Saneamiento Ambiental" },
                { num: "12.9", text: "Clínica de Tuberculosis" },
                { num: "12.10", text: "Trabajo Social" },
                { num: "12.11", text: "Emergencia" },
            ];
            const baseSort = 14;
            subQuestions.forEach((sq, i) => {
                const qId = (0, node_crypto_1.randomUUID)();
                qStmt.run(qId, satForm.id, baseSort + i, sq.num, sq.text, "scale_4", now);
                scale4Opts.forEach((opt, j) => {
                    oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now);
                });
            });
        }
        // Migración: corregir orden final de preguntas encuesta satisfacción
        const ordenFinal = [
            { number: "1", sort_order: 0 },
            { number: "2", sort_order: 1 },
            { number: "3", sort_order: 2 },
            { number: "4", sort_order: 3 },
            { number: "5", sort_order: 4 },
            { number: "6", sort_order: 5 },
            { number: "7", sort_order: 6 },
            { number: "8", sort_order: 7 },
            { number: "9", sort_order: 8 },
            { number: "10", sort_order: 9 },
            { number: "11.1", sort_order: 10 },
            { number: "11.2", sort_order: 11 },
            { number: "11.3", sort_order: 12 },
            { number: "11.4", sort_order: 13 },
            { number: "12.1", sort_order: 14 },
            { number: "12.2", sort_order: 15 },
            { number: "12.3", sort_order: 16 },
            { number: "12.4", sort_order: 17 },
            { number: "12.5", sort_order: 18 },
            { number: "12.6", sort_order: 19 },
            { number: "12.7", sort_order: 20 },
            { number: "12.8", sort_order: 21 },
            { number: "12.9", sort_order: 22 },
            { number: "12.10", sort_order: 23 },
            { number: "12.11", sort_order: 24 },
            { number: "13", sort_order: 25 },
            { number: "14", sort_order: 26 },
            { number: "15", sort_order: 27 },
            { number: "16", sort_order: 28 },
            { number: "17", sort_order: 29 },
            { number: "18", sort_order: 30 },
            { number: "19", sort_order: 31 },
            { number: "20", sort_order: 32 },
            { number: "21", sort_order: 33 },
            { number: "22", sort_order: 34 },
            { number: "23", sort_order: 35 },
            { number: "24", sort_order: 36 },
            { number: "25", sort_order: 37 },
            { number: "26", sort_order: 38 },
            { number: "27", sort_order: 39 },
            { number: "28", sort_order: 40 },
        ];
        const updateSortStmt = exports.db.prepare("UPDATE survey_form_questions SET sort_order = ? WHERE form_id = ? AND number = ?");
        for (const { number, sort_order } of ordenFinal) {
            updateSortStmt.run(sort_order, satForm.id, number);
        }
        // Migración: poner pregunta dificultad en 17 (orientación→18, medicamentos→19)
        const q17 = exports.db.prepare("SELECT id, text FROM survey_form_questions WHERE form_id = ? AND number = '17'").get(satForm.id);
        if (q17?.text.includes("orientación")) {
            exports.db.prepare("UPDATE survey_form_questions SET text = ? WHERE id = ?").run("¿Tuvo dificultad para comprender las instrucciones de su tratamiento y/o toma de medicamentos?", q17.id);
            exports.db.prepare("UPDATE survey_form_questions SET text = ? WHERE form_id = ? AND number = '18'").run("¿Recibió alguna orientación para su tratamiento y/o de medicamentos?", satForm.id);
            exports.db.prepare("UPDATE survey_form_questions SET text = ? WHERE form_id = ? AND number = '19'").run("¿Le entregaron los medicamentos recetados?", satForm.id);
            for (const qn of ["17", "18", "19"]) {
                const q = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = ?").get(satForm.id, qn);
                if (!q)
                    continue;
                const opts = exports.db.prepare("SELECT id, text FROM survey_form_options WHERE question_id = ?").all(q.id);
                const weights = qn === "17" ? { SI: 0, NO: 100 } : { SI: 100, NO: 0 };
                for (const o of opts) {
                    const w = o.text.toUpperCase() === "SI" ? weights.SI : weights.NO;
                    exports.db.prepare("UPDATE survey_form_options SET weight = ? WHERE id = ?").run(w, o.id);
                }
            }
        }
        // Migración: nueva pregunta 18 (laboratorio resultados), bajar orientación→19, medicamentos→20, etc.
        const q18 = exports.db.prepare("SELECT id, text, sort_order FROM survey_form_questions WHERE form_id = ? AND number = '18'").get(satForm.id);
        if (q18?.text.includes("Recibió alguna orientación")) {
            const sort18 = q18.sort_order;
            for (const n of [26, 25, 24, 23, 22, 21, 20, 19, 18]) {
                const q = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = ?").get(satForm.id, String(n));
                if (q) {
                    exports.db.prepare("UPDATE survey_form_questions SET number = ?, sort_order = sort_order + 1 WHERE id = ?").run(String(n + 1), q.id);
                }
            }
            const now = new Date().toISOString();
            const newQ18Id = (0, node_crypto_1.randomUUID)();
            const labOpts = [
                { text: "Mismo día (1 a 3 horas)", weight: 100 },
                { text: "Mismo día (3 a 6 horas)", weight: 75 },
                { text: "Siguiente día", weight: 50 },
                { text: "Una semana", weight: 0 },
            ];
            exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(newQ18Id, satForm.id, sort18, "18", "Si le han realizado pruebas de Laboratorio en este centro de salud ¿en cuánto tiempo le han entregado los resultados?", "multiple_choice", now);
            const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
            labOpts.forEach((opt, j) => {
                oStmt.run((0, node_crypto_1.randomUUID)(), newQ18Id, opt.text, opt.weight, j, now);
            });
        }
        // Migración: intercambiar 15↔19 y 16↔20 (orientación/medicamentos suben, plática/pago bajan)
        const q15 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '15'").get(satForm.id);
        const q19 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '19'").get(satForm.id);
        const q16 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '16'").get(satForm.id);
        const q20 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '20'").get(satForm.id);
        const q15Text = exports.db.prepare("SELECT text FROM survey_form_questions WHERE form_id = ? AND number = '15'").get(satForm.id);
        if (q15 && q19 && q16 && q20 && q15Text?.text.includes("plática")) {
            exports.db.prepare("UPDATE survey_form_questions SET number = '15_tmp' WHERE id = ?").run(q15.id);
            exports.db.prepare("UPDATE survey_form_questions SET number = '15' WHERE id = ?").run(q19.id);
            exports.db.prepare("UPDATE survey_form_questions SET number = '19' WHERE id = ?").run(q15.id);
            exports.db.prepare("UPDATE survey_form_questions SET number = '16_tmp' WHERE id = ?").run(q16.id);
            exports.db.prepare("UPDATE survey_form_questions SET number = '16' WHERE id = ?").run(q20.id);
            exports.db.prepare("UPDATE survey_form_questions SET number = '20' WHERE id = ?").run(q16.id);
        }
        // Migración: nueva pregunta 23 (Recomendaría el servicio), bajar "qué mejorar" a 24, etc.
        const q23 = exports.db.prepare("SELECT id, text, sort_order FROM survey_form_questions WHERE form_id = ? AND number = '23'").get(satForm.id);
        if (q23?.text.includes("Qué cree usted que se debe mejorar")) {
            const sort23 = q23.sort_order;
            for (const n of [27, 26, 25, 24, 23]) {
                const q = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = ?").get(satForm.id, String(n));
                if (q) {
                    exports.db.prepare("UPDATE survey_form_questions SET number = ?, sort_order = sort_order + 1 WHERE id = ?").run(String(n + 1), q.id);
                }
            }
            const now = new Date().toISOString();
            const newQ23Id = (0, node_crypto_1.randomUUID)();
            exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(newQ23Id, satForm.id, sort23, "23", "¿Recomendaría el servicio?", "yes_no", now);
            const yesNoOpts = [
                { text: "SI", weight: 100 },
                { text: "NO", weight: 0 },
            ];
            const oStmt2 = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
            yesNoOpts.forEach((opt, j) => {
                oStmt2.run((0, node_crypto_1.randomUUID)(), newQ23Id, opt.text, opt.weight, j, now);
            });
        }
        // Migración: añadir opción "Otros" a pregunta 24 (qué mejorar)
        const q24 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '24'").get(satForm.id);
        if (q24) {
            const otrosOpt = exports.db.prepare("SELECT id, text FROM survey_form_options WHERE question_id = ? AND UPPER(text) LIKE '%OTROS%'").get(q24.id);
            if (!otrosOpt) {
                const optsCount = exports.db.prepare("SELECT COUNT(*) as c FROM survey_form_options WHERE question_id = ?").get(q24.id);
                exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)")
                    .run((0, node_crypto_1.randomUUID)(), q24.id, "OTROS", 0, optsCount.c, new Date().toISOString());
            }
            else if (otrosOpt.text !== "OTROS") {
                exports.db.prepare("UPDATE survey_form_options SET text = ? WHERE id = ?").run("OTROS", otrosOpt.id);
            }
        }
        // Migración: ponderación descendente 100%→0 en preguntas 24-27
        const pesos24 = [100, 75, 50, 0]; // TIEMPO DE ESPERA, TRATO, INSTALACIONES, OTROS
        const pesos25 = [100, 75, 50, 0]; // 15-19, 20-39, 40-59, 60+
        const pesos26 = [100, 0]; // Hombre, Mujer
        const pesos27 = [100, 75, 50, 0]; // LADINO, MAYA, XINCA, GARIFUNA
        const pesosPorPregunta = { "24": pesos24, "25": pesos25, "26": pesos26, "27": pesos27 };
        for (const qn of ["24", "25", "26", "27"]) {
            const q = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = ?").get(satForm.id, qn);
            const pesos = pesosPorPregunta[qn];
            if (q && pesos) {
                const opts = exports.db.prepare("SELECT id, sort_order FROM survey_form_options WHERE question_id = ? ORDER BY sort_order").all(q.id);
                opts.forEach((o, i) => {
                    const w = i < pesos.length ? pesos[i] : 0;
                    exports.db.prepare("UPDATE survey_form_options SET weight = ? WHERE id = ?").run(w, o.id);
                });
            }
        }
    }
    // Seed encuesta de satisfacción - Maternidad (Ministerio de Salud)
    const matForm = exports.db.prepare("SELECT id FROM survey_forms WHERE code = 'SATISFACCION_MATERNIDAD'").get();
    if (!matForm) {
        const now = new Date().toISOString();
        const formId = (0, node_crypto_1.randomUUID)();
        exports.db.prepare("INSERT INTO survey_forms (id, name, code, created_at) VALUES (?, ?, ?, ?)")
            .run(formId, "Encuesta de Satisfacción del Usuario/a - Maternidad", "SATISFACCION_MATERNIDAD", now);
        const scale4 = [{ text: "Mal", weight: 0 }, { text: "Regular", weight: 50 }, { text: "Bien", weight: 75 }, { text: "Muy bien", weight: 100 }];
        const yesNo = [{ text: "SI", weight: 100 }, { text: "NO", weight: 0 }];
        const questions = [
            { num: "1", text: "¿Cuando ha solicitado consulta en esta maternidad, ¿le han atendido?", type: "yes_no", options: yesNo },
            { num: "2", text: "¿Cómo le atendieron en admisión?", type: "scale_4", options: scale4 },
            { num: "3", text: "¿Su control prenatal lo lleva en esta maternidad?", type: "yes_no", options: yesNo },
            { num: "3.1", text: "Si la respuesta fue Sí, ¿cómo fue atendida durante su control prenatal?", type: "scale_4", options: scale4 },
            { num: "4", text: "¿Cómo le atendió el médico cuando ingresó a la Maternidad?", type: "scale_4", options: scale4 },
            { num: "5", text: "¿Cómo le atendieron en su trabajo de parto?", type: "scale_4", options: scale4 },
            { num: "6", text: "¿Cómo le atendieron a la hora de presentarle y entregarle su bebé?", type: "scale_4", options: scale4 },
            { num: "7", text: "¿Cómo le atendió el médico en el encamamiento?", type: "scale_4", options: scale4 },
            { num: "8", text: "¿Cómo le atendió enfermería en el encamamiento?", type: "scale_4", options: scale4 },
            { num: "9", text: "¿El médico pediatra evaluó a su bebé?", type: "yes_no", options: yesNo },
            { num: "9.1", text: "Si la respuesta fue Sí, ¿cómo le atendió el médico pediatra?", type: "scale_4", options: scale4 },
            { num: "10", text: "¿Cómo le atendió la trabajadora social?", type: "scale_4", options: scale4 },
            { num: "11", text: "¿Cómo le atendió el personal de farmacia?", type: "scale_4", options: scale4 },
            { num: "12", text: "¿Cómo le atendió el personal de laboratorio?", type: "scale_4", options: scale4 },
            { num: "13.1", text: "¿Cómo le atendió el personal de apoyo? — Secretaria", type: "scale_4", options: scale4 },
            { num: "13.2", text: "Limpieza", type: "scale_4", options: scale4 },
            { num: "13.3", text: "Guardianía", type: "scale_4", options: scale4 },
            { num: "13.4", text: "Otro (agregar otro)", type: "observation", options: [] },
            { num: "14.1", text: "¿Si le atendió otro profesional de la maternidad, ¿cómo le atendieron? — Nutricionista", type: "scale_4", options: scale4 },
            { num: "14.2", text: "Odontología", type: "scale_4", options: scale4 },
            { num: "14.3", text: "Psicología", type: "scale_4", options: scale4 },
            { num: "14.4", text: "Otro (agregar otro profesional de maternidad)", type: "observation", options: [] },
            { num: "15", text: "¿Se le dio plan educacional del cuidado de la madre?", type: "yes_no", options: yesNo },
            { num: "16", text: "¿Se le dio plan educacional sobre el cuidado del bebé?", type: "yes_no", options: yesNo },
            { num: "17", text: "¿Cómo le pareció el tiempo de espera para recibir la atención?", type: "scale_4", options: scale4 },
            { num: "18", text: "¿Cómo considera la limpieza de la maternidad?", type: "scale_4", options: scale4 },
            { num: "19", text: "¿Le fue solicitado algún tipo de pago por el servicio brindado?", type: "yes_no", options: yesNo },
            { num: "20", text: "¿Recibió alguna orientación para su tratamiento y/o toma de medicamentos?", type: "yes_no", options: yesNo },
            { num: "21", text: "¿Le entregaron los medicamentos recetados?", type: "yes_no", options: yesNo },
            { num: "22", text: "¿Tuvo dificultad para comprender las instrucciones de su tratamiento y/o toma de medicamentos?", type: "yes_no", options: yesNo },
            { num: "23", text: "¿Respetaron su privacidad durante la atención?", type: "yes_no", options: yesNo },
            { num: "24", text: "¿Regresaría a esta maternidad para que le atiendan?", type: "yes_no", options: yesNo },
            { num: "25", text: "¿En el último mes ha recibido alguna charla sobre su salud y bienestar?", type: "yes_no", options: yesNo },
            { num: "26", text: "¿Recomendaría este servicio?", type: "yes_no", options: yesNo },
            { num: "27", text: "¿Cómo le pareció la atención en su egreso?", type: "scale_4", options: scale4 },
            { num: "28", text: "¿Qué cree usted que se debe mejorar en el servicio?", type: "multiple_choice", options: [{ text: "Tiempo espera", weight: 100 }, { text: "Trato del personal", weight: 75 }, { text: "Instalaciones", weight: 50 }, { text: "Otro", weight: 0 }] },
            { num: "29", text: "Edad del entrevistado (a)", type: "demographic", options: [{ text: "15-19", weight: 100 }, { text: "20-39", weight: 75 }, { text: "40-59", weight: 50 }, { text: "60+", weight: 0 }] },
            { num: "30", text: "Sexo", type: "demographic", options: [{ text: "Hombre", weight: 100 }, { text: "Mujer", weight: 0 }] },
            { num: "31", text: "Etnia del entrevistado (a)", type: "demographic", options: [{ text: "Ladina", weight: 100 }, { text: "Maya", weight: 75 }, { text: "Xinca", weight: 50 }, { text: "Garífuna", weight: 0 }] },
            { num: "32", text: "Observaciones generales", type: "observation", options: [] },
        ];
        const qStmt = exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
        const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
        questions.forEach((q, i) => {
            const qId = (0, node_crypto_1.randomUUID)();
            qStmt.run(qId, formId, i, q.num, q.text, q.type, now);
            q.options.forEach((opt, j) => {
                oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now);
            });
        });
    }
    // Migración: agregar pregunta 12.12 (agregar otro servicio) a SATISFACCION, antes de la 13
    const satFormForMig = exports.db.prepare("SELECT id FROM survey_forms WHERE code = 'SATISFACCION'").get();
    if (satFormForMig) {
        const has12_12 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '12.12'").get(satFormForMig.id);
        if (!has12_12) {
            const q13 = exports.db.prepare("SELECT sort_order FROM survey_form_questions WHERE form_id = ? AND number = '13'").get(satFormForMig.id);
            const sort12_12 = q13 != null ? q13.sort_order : 25;
            exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 1 WHERE form_id = ? AND sort_order >= ?").run(satFormForMig.id, sort12_12);
            const now = new Date().toISOString();
            const q12_12Id = (0, node_crypto_1.randomUUID)();
            exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
                .run(q12_12Id, satFormForMig.id, sort12_12, "12.12", "Otro (agregar otro servicio)", "observation", now);
        }
    }
    // Migración: reemplazar Q13 de maternidad por 13.1-13.4 (Secretaria, Limpieza, Guardianía, Otro)
    const matFormForMig = exports.db.prepare("SELECT id FROM survey_forms WHERE code = 'SATISFACCION_MATERNIDAD'").get();
    if (matFormForMig) {
        const has13_1 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '13.1'").get(matFormForMig.id);
        if (!has13_1) {
            const oldQ13 = exports.db.prepare("SELECT id, sort_order FROM survey_form_questions WHERE form_id = ? AND number = '13'").get(matFormForMig.id);
            if (oldQ13) {
                const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(oldQ13.id);
                for (const o of optIds) {
                    exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
                }
                exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(oldQ13.id);
                exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(oldQ13.id);
            }
            const now = new Date().toISOString();
            const scale4Opts = [
                { text: "Mal", weight: 0 },
                { text: "Regular", weight: 50 },
                { text: "Bien", weight: 75 },
                { text: "Muy bien", weight: 100 },
            ];
            const qStmt = exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
            const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
            const sortBase = oldQ13?.sort_order ?? 12;
            exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 3 WHERE form_id = ? AND sort_order > ?").run(matFormForMig.id, sortBase);
            const subQs = [
                { num: "13.1", text: "¿Cómo le atendió el personal de apoyo? — Secretaria", type: "scale_4", options: scale4Opts },
                { num: "13.2", text: "Limpieza", type: "scale_4", options: scale4Opts },
                { num: "13.3", text: "Guardianía", type: "scale_4", options: scale4Opts },
                { num: "13.4", text: "Otro (agregar otro)", type: "observation", options: [] },
            ];
            subQs.forEach((sq, i) => {
                const qId = (0, node_crypto_1.randomUUID)();
                qStmt.run(qId, matFormForMig.id, sortBase + i, sq.num, sq.text, sq.type, now);
                sq.options.forEach((opt, j) => {
                    oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now);
                });
            });
        }
        // Reparación: eliminar 12.1 de maternidad (pertenece a centro de salud) y asegurar 13.1-13.4
        const errant12_1 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '12.1'").get(matFormForMig.id);
        if (errant12_1) {
            const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(errant12_1.id);
            for (const o of optIds) {
                exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
            }
            exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(errant12_1.id);
            exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(errant12_1.id);
        }
        const has13_2 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '13.2'").get(matFormForMig.id);
        const has13_3 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '13.3'").get(matFormForMig.id);
        const has13_4 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '13.4'").get(matFormForMig.id);
        if (!has13_2 || !has13_3 || !has13_4) {
            const now = new Date().toISOString();
            const scale4Opts = [
                { text: "Mal", weight: 0 },
                { text: "Regular", weight: 50 },
                { text: "Bien", weight: 75 },
                { text: "Muy bien", weight: 100 },
            ];
            const qStmt = exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
            const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
            const q13_1 = exports.db.prepare("SELECT sort_order FROM survey_form_questions WHERE form_id = ? AND number = '13.1'").get(matFormForMig.id);
            const sortBase = q13_1?.sort_order ?? 12;
            if (!has13_2) {
                const qId = (0, node_crypto_1.randomUUID)();
                qStmt.run(qId, matFormForMig.id, sortBase + 1, "13.2", "Limpieza", "scale_4", now);
                scale4Opts.forEach((opt, j) => oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now));
                exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 1 WHERE form_id = ? AND sort_order > ?").run(matFormForMig.id, sortBase + 1);
            }
            if (!has13_3) {
                const qId = (0, node_crypto_1.randomUUID)();
                const so = exports.db.prepare("SELECT sort_order FROM survey_form_questions WHERE form_id = ? AND number = '13.2'").get(matFormForMig.id);
                const s = so?.sort_order ?? sortBase + 2;
                qStmt.run(qId, matFormForMig.id, s + 1, "13.3", "Guardianía", "scale_4", now);
                scale4Opts.forEach((opt, j) => oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now));
                exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 1 WHERE form_id = ? AND sort_order > ?").run(matFormForMig.id, s);
            }
            if (!has13_4) {
                const so = exports.db.prepare("SELECT sort_order FROM survey_form_questions WHERE form_id = ? AND number = '13.3'").get(matFormForMig.id);
                const s = so?.sort_order ?? sortBase + 3;
                const qId = (0, node_crypto_1.randomUUID)();
                qStmt.run(qId, matFormForMig.id, s + 1, "13.4", "Otro (agregar otro)", "observation", now);
                exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 1 WHERE form_id = ? AND sort_order > ?").run(matFormForMig.id, s);
            }
        }
        // Asegurar orden correcto en maternidad: 13.1-13.4, 14.1-14.4, 15...
        const q12 = exports.db.prepare("SELECT sort_order FROM survey_form_questions WHERE form_id = ? AND number = '12'").get(matFormForMig.id);
        const baseSort = q12 != null ? q12.sort_order + 1 : 12;
        const matOrden = [
            { number: "13.1", sort_order: baseSort },
            { number: "13.2", sort_order: baseSort + 1 },
            { number: "13.3", sort_order: baseSort + 2 },
            { number: "13.4", sort_order: baseSort + 3 },
            { number: "14.1", sort_order: baseSort + 4 },
            { number: "14.2", sort_order: baseSort + 5 },
            { number: "14.3", sort_order: baseSort + 6 },
            { number: "14.4", sort_order: baseSort + 7 },
            { number: "15", sort_order: baseSort + 8 },
        ];
        const matUpd = exports.db.prepare("UPDATE survey_form_questions SET sort_order = ? WHERE form_id = ? AND number = ?");
        for (const m of matOrden) {
            const exists = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = ?").get(matFormForMig.id, m.number);
            if (exists)
                matUpd.run(m.sort_order, matFormForMig.id, m.number);
        }
        exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 10 WHERE form_id = ? AND number NOT IN ('13.1','13.2','13.3','13.4','14.1','14.2','14.3','14.4','15') AND sort_order >= ? AND sort_order <= ?").run(matFormForMig.id, baseSort, baseSort + 9);
        // Migración: reemplazar 14 y 14.1 antiguos por 14.1-14.4 (Nutricionista, Odontología, Psicología, Otro)
        const has14_2 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '14.2'").get(matFormForMig.id);
        if (!has14_2) {
            const now = new Date().toISOString();
            const scale4Opts = [
                { text: "Mal", weight: 0 },
                { text: "Regular", weight: 50 },
                { text: "Bien", weight: 75 },
                { text: "Muy bien", weight: 100 },
            ];
            const qStmt = exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
            const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
            // Eliminar 14 y 14.1 antiguos (si existen)
            const old14 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '14'").get(matFormForMig.id);
            const old14_1 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '14.1'").get(matFormForMig.id);
            for (const oldQ of [old14, old14_1]) {
                if (oldQ) {
                    const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(oldQ.id);
                    for (const o of optIds) {
                        exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
                    }
                    exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(oldQ.id);
                    exports.db.prepare("DELETE FROM survey_response_observations WHERE question_id = ?").run(oldQ.id);
                    exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(oldQ.id);
                }
            }
            const q13_4 = exports.db.prepare("SELECT sort_order FROM survey_form_questions WHERE form_id = ? AND number = '13.4'").get(matFormForMig.id);
            const sortBase = (q13_4?.sort_order ?? baseSort + 3) + 1;
            const subQs = [
                { num: "14.1", text: "¿Si le atendió otro profesional de la maternidad, ¿cómo le atendieron? — Nutricionista", type: "scale_4", options: scale4Opts },
                { num: "14.2", text: "Odontología", type: "scale_4", options: scale4Opts },
                { num: "14.3", text: "Psicología", type: "scale_4", options: scale4Opts },
                { num: "14.4", text: "Otro (agregar otro profesional de maternidad)", type: "observation", options: [] },
            ];
            subQs.forEach((sq, i) => {
                const qId = (0, node_crypto_1.randomUUID)();
                qStmt.run(qId, matFormForMig.id, sortBase + i, sq.num, sq.text, sq.type, now);
                sq.options.forEach((opt, j) => oStmt.run((0, node_crypto_1.randomUUID)(), qId, opt.text, opt.weight, j, now));
            });
        }
        // Migración: Q26 maternidad -> "¿Recomendaría este servicio?"
        exports.db.prepare("UPDATE survey_form_questions SET text = ? WHERE form_id = ? AND number = '26'").run("¿Recomendaría este servicio?", matFormForMig.id);
        // Migración: eliminar duplicados de 14.1, 14.2, 14.3, 14.4 en maternidad (mantener solo uno de cada número)
        const removeDuplicateQuestions = (formId, numbers) => {
            for (const num of numbers) {
                const dupes = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = ? ORDER BY sort_order, id").all(formId, num);
                if (dupes.length > 1) {
                    for (let i = 1; i < dupes.length; i++) {
                        const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(dupes[i].id);
                        for (const o of optIds)
                            exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
                        exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(dupes[i].id);
                        exports.db.prepare("DELETE FROM survey_response_observations WHERE question_id = ?").run(dupes[i].id);
                        exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(dupes[i].id);
                    }
                }
            }
        };
        removeDuplicateQuestions(matFormForMig.id, ["14.1", "14.2", "14.3", "14.4"]);
        // Eliminar pregunta 14 antigua si existe (solo scale_4 genérico, ya reemplazada por 14.1-14.4)
        const old14 = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '14'").get(matFormForMig.id);
        if (old14) {
            const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(old14.id);
            for (const o of optIds)
                exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
            exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(old14.id);
            exports.db.prepare("DELETE FROM survey_response_observations WHERE question_id = ?").run(old14.id);
            exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(old14.id);
        }
        // Migración: agregar 3.1 "¿Cómo fue atendida durante su control prenatal?" (scale_4) a maternidad
        const has3_1 = exports.db.prepare("SELECT 1 FROM survey_form_questions WHERE form_id = ? AND number = '3.1'").get(matFormForMig.id);
        if (!has3_1) {
            const q3 = exports.db.prepare("SELECT id, sort_order FROM survey_form_questions WHERE form_id = ? AND number = '3'").get(matFormForMig.id);
            if (q3) {
                exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 1 WHERE form_id = ? AND sort_order > ?").run(matFormForMig.id, q3.sort_order);
                const now = new Date().toISOString();
                const q3_1Id = (0, node_crypto_1.randomUUID)();
                const scale4Opts = [
                    { text: "Mal", weight: 0 },
                    { text: "Regular", weight: 50 },
                    { text: "Bien", weight: 75 },
                    { text: "Muy bien", weight: 100 },
                ];
                exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
                    .run(q3_1Id, matFormForMig.id, q3.sort_order + 1, "3.1", "Si la respuesta fue Sí, ¿cómo fue atendida durante su control prenatal?", "scale_4", now);
                const oStmt = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
                scale4Opts.forEach((opt, j) => oStmt.run((0, node_crypto_1.randomUUID)(), q3_1Id, opt.text, opt.weight, j, now));
            }
        }
        // Maternidad: textos 3.1 y 9.1 (si la respuesta previa fue Sí)
        exports.db.prepare("UPDATE survey_form_questions SET text = ? WHERE form_id = ? AND number = '3.1'").run("Si la respuesta fue Sí, ¿cómo fue atendida durante su control prenatal?", matFormForMig.id);
        exports.db.prepare("UPDATE survey_form_questions SET text = ? WHERE form_id = ? AND number = '9.1'").run("Si la respuesta fue Sí, ¿cómo le atendió el médico pediatra?", matFormForMig.id);
        exports.db.prepare("UPDATE survey_form_questions SET text = ? WHERE form_id = ? AND number = '20'").run("¿Recibió alguna orientación para su tratamiento y/o toma de medicamentos?", matFormForMig.id);
        // Maternidad: pregunta 24 — regresaría a esta maternidad (entre 23 y 25)
        const matQ24YesNo = exports.db.prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '24' AND type = 'yes_no'").get(matFormForMig.id);
        if (!matQ24YesNo) {
            const q23So = exports.db.prepare("SELECT sort_order FROM survey_form_questions WHERE form_id = ? AND number = '23'").get(matFormForMig.id);
            if (q23So) {
                exports.db.prepare("UPDATE survey_form_questions SET sort_order = sort_order + 1 WHERE form_id = ? AND sort_order > ?").run(matFormForMig.id, q23So.sort_order);
                const now24 = new Date().toISOString();
                const q24NewId = (0, node_crypto_1.randomUUID)();
                exports.db.prepare("INSERT INTO survey_form_questions (id, form_id, sort_order, number, text, type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(q24NewId, matFormForMig.id, q23So.sort_order + 1, "24", "¿Regresaría a esta maternidad para que le atiendan?", "yes_no", now24);
                const o24 = exports.db.prepare("INSERT INTO survey_form_options (id, question_id, text, weight, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)");
                o24.run((0, node_crypto_1.randomUUID)(), q24NewId, "SI", 100, 0, now24);
                o24.run((0, node_crypto_1.randomUUID)(), q24NewId, "NO", 0, 1, now24);
            }
        }
        // Maternidad: dos preguntas número 24 (Sí/No "regresaría" + multiple_choice antigua "qué mejorar") —
        // la segunda debe ser 28; si ya existe 28, eliminar la MC duplicada con número 24.
        const all24 = exports.db
            .prepare("SELECT id, type FROM survey_form_questions WHERE form_id = ? AND number = '24'")
            .all(matFormForMig.id);
        if (all24.length > 1) {
            const yesNo24 = all24.find((x) => x.type === "yes_no");
            const mc24 = all24.find((x) => x.type === "multiple_choice");
            if (yesNo24 && mc24) {
                const has28 = exports.db
                    .prepare("SELECT id FROM survey_form_questions WHERE form_id = ? AND number = '28'")
                    .get(matFormForMig.id);
                if (has28) {
                    const optIds = exports.db.prepare("SELECT id FROM survey_form_options WHERE question_id = ?").all(mc24.id);
                    for (const o of optIds)
                        exports.db.prepare("DELETE FROM survey_instance_responses WHERE option_id = ?").run(o.id);
                    exports.db.prepare("DELETE FROM survey_form_options WHERE question_id = ?").run(mc24.id);
                    exports.db.prepare("DELETE FROM survey_response_observations WHERE question_id = ?").run(mc24.id);
                    exports.db.prepare("DELETE FROM survey_form_questions WHERE id = ?").run(mc24.id);
                }
                else {
                    exports.db.prepare("UPDATE survey_form_questions SET number = '28' WHERE id = ?").run(mc24.id);
                }
            }
        }
        // Limpieza final: eliminar duplicados 14.4 (y 14.1-14.3) de nuevo por si acaso
        removeDuplicateQuestions(matFormForMig.id, ["14.4", "14.1", "14.2", "14.3"]);
    }
    // Seed estándares de atención integral (10 estándares de los PDFs del ministerio)
    const standardsCount = exports.db.prepare("SELECT COUNT(*) as c FROM standards").get();
    if (standardsCount.c === 0) {
        const now = new Date().toISOString();
        const standards = [
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Atención Integral - Admisión y Registro", code: "ADM_REG" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Atención Integral - Durante el Embarazo", code: "EMB" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Atención Integral - Durante el Parto", code: "PARTO" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Atención Integral - Durante el Puerperio Ambulatorio", code: "PUERP" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Atención Integral - Neonatal, en Consulta Externa", code: "NEON_CE" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Atención Integral - Niños lactantes 29 días a menores de 5 años", code: "LACT_5" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Atención con Normas de Cortesía y Pertinencia Cultural", code: "CORT_CULT" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Laboratorio", code: "LAB" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Bioseguridad", code: "BIOSEG" },
            { id: (0, node_crypto_1.randomUUID)(), name: "Estándares de Infraestructura", code: "INFRA" },
        ];
        const stmt = exports.db.prepare("INSERT INTO standards (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)");
        for (const s of standards) {
            const desc = s.code === "ADM_REG"
                ? "Toda usuaria/o cuenta con admisión y registro completo."
                : s.code === "EMB"
                    ? "Durante el embarazo: evaluación inicial, atención prenatal, orientación, tratamiento, suplementación y vacunación."
                    : s.code === "PARTO"
                        ? "Durante el parto: evaluación integral, partograma, y atención neonatal en el nacimiento."
                        : s.code === "PUERP"
                            ? "Durante el puerperio ambulatorio: evaluación inicial, control del puerperio, tratamiento y orientación."
                            : s.code === "NEON_CE"
                                ? "Neonato en consulta externa: orientación preventiva, tratamiento y control."
                                : s.code === "LACT_5"
                                    ? "Niñas/os 29 días a menores de 5 años: evaluación, monitoreo, atención integral, orientación y vacunación."
                                    : s.code === "CORT_CULT"
                                        ? "Normas de cortesía (criterios 1–8) y pertinencia cultural (9–13), según normas."
                                        : s.code === "LAB"
                                            ? "Laboratorio: pruebas básicas, toma de muestras, procesamiento y calidad."
                                            : s.code === "BIOSEG"
                                                ? "Bioseguridad: lavado de manos, limpieza, esterilización, EPP, ropa, manejo de desechos."
                                                : s.code === "INFRA"
                                                    ? "El establecimiento de salud cuenta con infraestructura segura para brindar una atención a la población."
                                                    : null;
            stmt.run(s.id, s.name, s.code, desc, now);
        }
        const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
        // Criterios reales del Estándar 1 - Admisión y Registro (12 criterios)
        const admReg = standards.find((s) => s.code === "ADM_REG");
        const admRegCriteria = [
            { name: "Indaga el motivo de consulta (si existen signos de peligro prioriza la atención)", medio: "Observación" },
            { name: "Solicita carné a usuaria para búsqueda de expediente", medio: "Observación y Carné" },
            { name: "Busca expediente clínico si es re-consulta", medio: "Observación" },
            { name: "Elabora expediente clínico si es primera consulta", medio: "Expediente Clínico" },
            { name: "Entrega carné a usuaria (si es primera consulta)", medio: "Carné" },
            { name: "Orienta a usuaria sobre la importancia de llevar carné a su control de citas", medio: "Observación" },
            { name: "Orienta para que se dirija a la clínica correspondiente", medio: "Observación" },
            { name: "Traslada expedientes a clínica correspondiente", medio: "Observación" },
            { name: "Recopila y archiva los expedientes utilizados en consulta", medio: "Observación" },
            { name: "Resguarda los expedientes ordenadamente en archivos con llave", medio: "Observación" },
            { name: "Acceso a expedientes durante el horario de atención", medio: "Archivo" },
            { name: "Entrega expedientes utilizados al responsable de archivo", medio: "Observación y Entrevista a proveedor" },
        ];
        for (let i = 0; i < admRegCriteria.length; i++) {
            const c = admRegCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), admReg.id, c.name, `ADM_REG_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 2 - Durante el Embarazo (51 criterios)
        const emb = standards.find((s) => s.code === "EMB");
        const embCriteria = [
            // Preconsulta - Evaluación inicial (5)
            { name: "Identifica signos y síntomas de peligro y prioriza su atención con el proveedor de la consulta", medio: "Observación" },
            { name: "Evalúa signos vitales (presión arterial, temperatura, pulso, respiración)", medio: "Observación y Expediente Clínico" },
            { name: "Realiza control de peso y talla. (Si es antes de las 12 semanas, medición de circunferencia media de brazo)", medio: "Observación" },
            { name: "Registra la información en documentación correspondiente", medio: "Expediente Clínico" },
            { name: "Refiere a la clínica correspondiente", medio: "Observación" },
            // Atención en consulta (19)
            { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
            { name: "Informa a la usuaria el procedimiento a realizar", medio: "Observación y Entrevista a usuaria" },
            { name: "Determina edad gestacional por fecha de última regla (FUR) o altura uterina", medio: "Observación y Expediente Clínico" },
            { name: "Identifica presentación fetal de las 36 semanas en adelante", medio: "Observación y Expediente Clínico" },
            { name: "Evalúa frecuencia cardiaca fetal (FCF) de las 20 semanas en adelante", medio: "Observación y Expediente Clínico" },
            { name: "Activa Código Rojo si el caso lo amerita", medio: "Hoja de seguimiento de Código Rojo" },
            { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Hoja de Referencia y Contrareferencia y Expediente Clínico" },
            { name: "Registra vigilancia de la embarazada (si es primera consulta)", medio: "Ficha de vigilancia/de riesgo obstétrico de la embarazada" },
            { name: "Evalúa estado nutricional y ganancia de peso", medio: "Observación y Expediente Clínico" },
            { name: "Refiere para pruebas de laboratorio, según trimestre de embarazo, en formularios correspondientes con firma y sello del servicio", medio: "Observación, Formularios de laboratorio y Expediente Clínico" },
            { name: "Informa a usuaria resultados de pruebas de laboratorio", medio: "Observación, Expediente Clínico y Entrevista a usuaria" },
            { name: "Prescribe suplementación con hierro, ácido fólico y/o tratamiento según diagnóstico", medio: "Observación, Expediente Clínico, SIGSA 3 C/S" },
            { name: "Orienta sobre la importancia del tratamiento completo y el cumplimiento de las dosis recomendadas", medio: "Observación y Entrevista a usuaria" },
            { name: "Revisa carné y ordena vacuna Td y Tdap", medio: "Observación y Carné" },
            { name: "Realiza controles prenatales y evaluación nutricional. (Si se capta antes de las 12 semanas de embarazo y su seguimiento)", medio: "Expediente Clínico" },
            { name: "Refiere para evaluación odontológica al menos dos veces durante su control prenatal", medio: "Expediente Clínico" },
            { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Carné, Expediente Clínico, SIGSA 3 C/S" },
            { name: "Indaga si tiene dudas", medio: "Observación" },
            { name: "Refiere a la clínica correspondiente", medio: "Observación" },
            // Orientación y consejería (11)
            { name: "Importancia de los cuatro controles pre-natales", medio: "Observación y Expediente Clínico" },
            { name: "Signos y síntomas de peligro durante el embarazo", medio: "Observación y Expediente Clínico" },
            { name: "Importancia del control post-parto", medio: "Observación y Expediente Clínico" },
            { name: "Alimentación durante el embarazo y uso de micronutrientes", medio: "Observación y Expediente Clínico" },
            { name: "Plan de parto", medio: "Observación y Expediente Clínico" },
            { name: "Plan de emergencia familiar", medio: "Observación y Expediente Clínico" },
            { name: "Plan de emergencia comunitario", medio: "Observación y Expediente Clínico" },
            { name: "Lactancia materna exclusiva", medio: "Observación y Expediente Clínico" },
            { name: "Planificación familiar", medio: "Observación y Expediente Clínico" },
            { name: "Oferta detección temprana de cáncer de cérvix, mediante Papanicolaou o IVAA", medio: "Observación y Libro de Consejería" },
            { name: "Pre y post prueba de VIH y Sífilis (Identificación de riesgos, consentimiento informado, resultado)", medio: "Observación y Libro de Consejería" },
            // Tratamiento prescrito (6)
            { name: "Entrega dosis completas del medicamento", medio: "Observación, Receta, SIGSA 4 C/S" },
            { name: "Explica dosis, horarios y efectos del tratamiento", medio: "Observación" },
            { name: "Verifica si comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
            { name: "Registra medicamento entregado y no entregado", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
            { name: "Solicita firma o huella digital (si se entrega medicamento)", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
            { name: "Hace énfasis en importancia de próxima cita", medio: "Observación y Carné" },
            // Suplementación (7)
            { name: "Entrega sulfato ferroso (2 tabletas cada 8 días). (24 tab)", medio: "SIGSA 4 C/S" },
            { name: "Entrega ácido fólico (1 tableta cada 8 días). (12 tab)", medio: "SIGSA 4 C/S" },
            { name: "Explica uso correcto de suplementos", medio: "Observación y Entrevista a usuaria" },
            { name: "Verifica si comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
            { name: "Registra suplemento entregado y no entregado", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
            { name: "Solicita firma o huella digital (si se entrega suplemento)", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
            { name: "Hace énfasis en importancia de próxima cita", medio: "Observación y Carné" },
            // Vacunación (3)
            { name: "Revisa carné", medio: "Observación" },
            { name: "Administra biológico (Td, Tdap)", medio: "Observación y Carné" },
            { name: "Registra la información en documentación correspondiente", medio: "Carné y SIGSA 5b" },
        ];
        for (let i = 0; i < embCriteria.length; i++) {
            const c = embCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), emb.id, c.name, `EMB_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 3 - Durante el Parto (28 criterios)
        const parto = standards.find((s) => s.code === "PARTO");
        const partoCriteria = [
            // Encamamiento - Evaluación integral (8)
            { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
            { name: "Determina edad gestacional por fecha de última regla (FUR) o altura uterina", medio: "Observación y Expediente Clínico" },
            { name: "Identifica presentación fetal", medio: "Observación y Expediente Clínico" },
            { name: "Evalúa frecuencia cardiaca fetal (FCF)", medio: "Observación y Expediente Clínico" },
            { name: "Realiza examen vaginal", medio: "Observación y Expediente Clínico" },
            { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico y Hoja de Referencia y Contrareferencia" },
            { name: "Inicia llenado de partograma", medio: "Partograma" },
            { name: "Registra la información en documentación correspondiente", medio: "Observación y Expediente Clínico" },
            // Labor y parto - Decisiones según partograma (4)
            { name: "Registra frecuencia cardíaca fetal (FCF) cada media hora", medio: "Observación, Partograma, Expediente Clínico y Entrevista a proveedor" },
            { name: "Realiza manejo de acuerdo a la desviación detectada de la curva", medio: "Hoja de seguimiento de Código Rojo" },
            { name: "Activa Código Rojo si el caso lo amerita", medio: "Expediente Clínico y Hoja de Referencia y Contrareferencia" },
            { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico y Partograma" },
            // Atención neonatal durante el nacimiento (16)
            { name: "Limpia vías aéreas en caso necesario", medio: "Observación y Expediente Clínico" },
            { name: "Seca al neonato con ropa limpia en forma cefalocaudal", medio: "Observación y Expediente Clínico" },
            { name: "Valora APGAR en el primer minuto y a los cinco minutos", medio: "Observación y Expediente Clínico" },
            { name: "Pinza cordón umbilical hasta que deje de pulsar (1 a 3 minutos)", medio: "Observación y Expediente Clínico" },
            { name: "Pesa (si no dispone de balanza, mide perímetro braquial utilizando cinta de Shakir), mide longitud y perímetro cefálico", medio: "Observación y Expediente Clínico" },
            { name: "Evalúa edad gestacional por método Capurro", medio: "Observación y Expediente Clínico" },
            { name: "Verifica signos y síntomas de peligro durante las primeras 24 horas de nacido", medio: "Observación y Expediente Clínico" },
            { name: "Aplica vitamina K (1mg) en recién nacido a término en cara anterior del muslo o 0.5 mg en recién nacido con peso menor de 1,500 gramos", medio: "Observación y Expediente Clínico" },
            { name: "Administra antibiótico profiláctico ocular", medio: "Observación y Expediente Clínico" },
            { name: "Administra antibiótico profiláctico vulvar", medio: "Observación y Expediente Clínico" },
            { name: "Administra vacuna Hepatitis B durante las primeras 24 hrs de vida", medio: "Expediente Clínico, Carné de la Niña/o" },
            { name: "Administra vacuna BCG", medio: "Expediente Clínico, Carné de la Niña/o" },
            { name: "Coloca pulsera de identificación", medio: "Observación y Expediente Clínico" },
            { name: "Promueve el inicio de lactancia materna durante la primera media hora de vida (calostro)", medio: "Observación y Entrevista a usuaria" },
            { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico, Hoja de Referencia y Contrareferencia" },
            { name: "Registra la información en documentación correspondiente", medio: "Libro de nacimientos, Expediente Clínico, Carné y Cuaderno de la niña y el niño (SIGSA 5a), SIGSA 3 C/S, SIGSA 4 C/S" },
        ];
        for (let i = 0; i < partoCriteria.length; i++) {
            const c = partoCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), parto.id, c.name, `PARTO_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 4 - Durante el Puerperio Ambulatorio (23 criterios)
        const puerp = standards.find((s) => s.code === "PUERP");
        const puerpCriteria = [
            // Preconsulta - Evaluación inicial (5)
            { name: "Identifica signos y síntomas de peligro y prioriza su atención con el proveedor de la consulta", medio: "Observación y Expediente Clínico" },
            { name: "Evalúa signos vitales (presión arterial, temperatura, pulso, respiración)", medio: "Observación y Expediente Clínico" },
            { name: "Realiza control de peso y talla", medio: "Expediente Clínico" },
            { name: "Registra la información en documentación correspondiente", medio: "Expediente Clínico" },
            { name: "Refiere a usuaria a la clínica correspondiente", medio: "Observación" },
            // Consulta - Control del puerperio (12)
            { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
            { name: "Informa a usuaria el procedimiento a realizar", medio: "Observación" },
            { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico y Hoja de Referencia y Contrareferencia" },
            { name: "Indaga si recibió control del puerperio, durante la primera semana", medio: "Observación y Expediente Clínico" },
            { name: "Realiza papanicolaou o IVAA después de los 40 días si no se lo ha realizado", medio: "Expediente Clínico" },
            { name: "Evalúa presencia de anemia", medio: "Observación y Expediente Clínico" },
            { name: "Refiere para pruebas de laboratorio, según diagnóstico, en formularios correspondientes con firma y sello del servicio", medio: "Observación, Formularios de laboratorio y Expediente Clínico" },
            { name: "Prescribe suplementación con hierro, ácido fólico y/o tratamiento según diagnóstico", medio: "Expediente Clínico, SIGSA 3 C/S" },
            { name: "Evalúa estado emocional de la usuaria", medio: "Observación y Expediente Clínico" },
            { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Expediente Clínico y SIGSA 3 C/S" },
            { name: "Indaga si tiene dudas", medio: "Observación" },
            { name: "Refiere a la clínica correspondiente", medio: "Observación" },
            // Post-consulta - Tratamiento prescrito (6)
            { name: "Entrega dosis completas del medicamento", medio: "Observación, Receta, SIGSA 4 C/S" },
            { name: "Explica dosis, horarios y efectos del tratamiento", medio: "Observación" },
            { name: "Verifica si la usuaria comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
            { name: "Registra medicamento entregado y no entregado", medio: "Observación y SIGSA 4 C/S" },
            { name: "Solicita firma o huella digital de usuaria (si se entrega medicamento)", medio: "Observación y SIGSA 4 C/S" },
            { name: "Recuerda próxima cita", medio: "Observación y Carné" },
        ];
        for (let i = 0; i < puerpCriteria.length; i++) {
            const c = puerpCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), puerp.id, c.name, `PUERP_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 5 - Neonatal, en Consulta Externa (15 criterios)
        const neonCe = standards.find((s) => s.code === "NEON_CE");
        const neonCeCriteria = [
            // Consulta - Monitoreo y vigilancia (3)
            { name: "Monitoreo del crecimiento y vigilancia del desarrollo", medio: "Observación y Expediente Clínico" },
            { name: "Signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
            { name: "Plan de emergencia familiar", medio: "Observación y Expediente Clínico" },
            // Orientación preventiva (6)
            { name: "Plan de emergencia comunitario", medio: "Observación y Expediente Clínico" },
            { name: "10 pasos para una lactancia materna eficaz", medio: "Observación y Expediente Clínico" },
            { name: "Cuidados del cordón umbilical", medio: "Observación y Expediente Clínico" },
            { name: "Técnica madre canguro/prematuros (< 2,500 gr.)", medio: "Observación y Expediente Clínico" },
            { name: "Enfermedades prevenibles por vacuna", medio: "Observación y Expediente Clínico" },
            { name: "Cuidados post-vacunación BCG", medio: "Observación y Expediente Clínico" },
            // Post-consulta - Tratamiento prescrito (6)
            { name: "Entrega dosis completas del medicamento", medio: "Observación, Receta y SIGSA 4 C/S" },
            { name: "Explica dosis y horarios del tratamiento", medio: "Observación" },
            { name: "Verifica si la madre o responsable comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
            { name: "Registra medicamento entregado y no entregado", medio: "SIGSA 4 C/S" },
            { name: "Solicita firma de la madre o responsable (si se entrega medicamento)", medio: "Observación y SIGSA 4 C/S" },
            { name: "Recuerda próxima cita", medio: "Observación y Carné de niña/o" },
        ];
        for (let i = 0; i < neonCeCriteria.length; i++) {
            const c = neonCeCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), neonCe.id, c.name, `NEON_CE_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 6 - Niños lactantes 29 días a menores de 5 años (41 criterios)
        const lact5 = standards.find((s) => s.code === "LACT_5");
        const lact5Criteria = [
            // Preconsulta - Evaluación inicial (5)
            { name: "Identifica signos y síntomas de peligro y prioriza su atención", medio: "Observación y Expediente Clínico" },
            { name: "Evalúa signos vitales (temperatura, pulso, respiración)", medio: "Observación y Expediente Clínico" },
            { name: "Pesa y mide longitud (< 2 años) o talla (≥ 2 años)", medio: "Expediente Clínico" },
            { name: "Registra la información en documentación correspondiente", medio: "Expediente Clínico" },
            { name: "Refiere a la clínica correspondiente", medio: "Observación" },
            // Preconsulta - Monitoreo de crecimiento (11)
            { name: "Revisa carné", medio: "Observación" },
            { name: "Monitorea crecimiento (peso, longitud/talla y perímetro cefálico) según edad", medio: "Observación, Expediente Clínico, Carné y Cuaderno de la niña y el niño (SIGSA 5a)" },
            { name: "Clasifica estado nutricional", medio: "Observación" },
            { name: "Explica el estado nutricional del niño/a", medio: "Observación" },
            { name: "Entrega suplementación con micronutrientes a niños 6 meses a menores de 5 años", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
            { name: "Entrega zinc a niños/as 6 meses a menores de 5 años por retardo de crecimiento", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
            { name: "Verifica esquema de vacunación", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
            { name: "Administra Vitamina A desde 6 meses a menor de 1 año (dosis única)", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
            { name: "Administra desparasitante a niños 1 año a menores de 5 años cada 6 meses", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
            { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Carné y Cuaderno (SIGSA 5a), SIGSA 5 DA" },
            { name: "Refiere a la clínica correspondiente si es necesario", medio: "Observación y Cuaderno (SIGSA 5a)" },
            // Consulta - Atención integral (11)
            { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
            { name: "Informa a la madre o responsable el procedimiento a realizar", medio: "Observación" },
            { name: "Evalúa estado nutricional y desarrollo", medio: "Observación y Expediente Clínico" },
            { name: "Clasifica estado nutricional del niño/a", medio: "Observación y Expediente Clínico" },
            { name: "Prescribe suplementación y/o tratamiento según diagnóstico", medio: "Observación y Expediente Clínico" },
            { name: "Refiere para pruebas de laboratorio según diagnóstico, en formularios correspondientes con firma y sello del servicio", medio: "Observación, Formularios de laboratorio y Expediente Clínico" },
            { name: "Informa resultados de pruebas de laboratorio", medio: "Observación y Expediente Clínico" },
            { name: "Revisa carné de vacunación", medio: "Observación y Carné" },
            { name: "Refiere para evaluación odontológica", medio: "Expediente Clínico" },
            { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Expediente Clínico y SIGSA 3 C/S" },
            { name: "Refiere a la clínica correspondiente", medio: "Observación" },
            // Consulta - Orientación preventiva (11)
            { name: "Alimentación complementaria y lactancia", medio: "Observación y Expediente Clínico" },
            { name: "Signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
            { name: "Higiene y cuidados del niño/a", medio: "Observación y Expediente Clínico" },
            { name: "Importancia del control de crecimiento", medio: "Observación y Expediente Clínico" },
            { name: "Prevención de anemia", medio: "Observación y Expediente Clínico" },
            { name: "Desarrollo psicomotor", medio: "Observación y Expediente Clínico" },
            { name: "Plan de emergencia familiar", medio: "Observación y Expediente Clínico" },
            { name: "Enfermedades prevenibles por vacuna", medio: "Observación y Expediente Clínico" },
            { name: "Prevención de accidentes", medio: "Observación y Expediente Clínico" },
            { name: "Cuidados en el hogar", medio: "Observación y Expediente Clínico" },
            { name: "Importancia de próxima cita", medio: "Observación y Expediente Clínico" },
            // Post-consulta - Vacunación (3)
            { name: "Revisa carné", medio: "Observación" },
            { name: "Administra biológico según esquema de vacunación", medio: "Observación y Carné de niña/o" },
            { name: "Registra la información en documentación correspondiente", medio: "Carné y Cuaderno de la niña y el niño (SIGSA 5a)" },
        ];
        for (let i = 0; i < lact5Criteria.length; i++) {
            const c = lact5Criteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), lact5.id, c.name, `LACT_5_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 7 - Cortesía y Pertinencia Cultural (13 criterios)
        const cortCult = standards.find((s) => s.code === "CORT_CULT");
        const cortCultCriteria = [
            // Normas de cortesía (8)
            { name: "Saluda con respeto y en tono cordial a la usuaria/o", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Se presenta con su nombre y cargo", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Llama a la usuaria/o por su nombre", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Informa el procedimiento a realizar", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Cumple criterios de privacidad durante el proceso de atención", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Permite el ingreso de un acompañante si la usuaria lo solicita", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Realiza entrevista de satisfacción de usuaria/o", medio: "Observación y Formato de Entrevista" },
            { name: "Existe buzón de sugerencias para la usuaria/o", medio: "Buzón de sugerencias" },
            // Pertinencia cultural (5)
            { name: "Atiende a la usuaria/o en su idioma materno o solicita intérprete", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Respeta la cosmovisión de cada usuaria/o", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Permite que la usuaria elija la posición en la cual desea que su parto sea atendido", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Respeta el deseo de la usuaria de ser atendida por un proveedor de su mismo sexo (si el servicio tiene la capacidad)", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Permite el uso de elementos terapéuticos adecuados a la cultura", medio: "Observación y Entrevista a usuaria/o" },
        ];
        for (let i = 0; i < cortCultCriteria.length; i++) {
            const c = cortCultCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), cortCult.id, c.name, `CORT_CULT_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 8 - Laboratorio (23 criterios)
        const lab = standards.find((s) => s.code === "LAB");
        const labCriteria = [
            // Pruebas básicas (9)
            { name: "Examen de orina", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "HB/HT (Hemoglobina/Hematocrito)", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "Glicemia", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "Grupo y Rh", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "Hematología", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "Prueba de VIH", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "VDRL o RPR", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "Examen de heces", medio: "Observación, Producción y Entrevista a laboratorista" },
            { name: "Gota Gruesa", medio: "Observación, Producción y Entrevista a laboratorista" },
            // Toma de muestras (6)
            { name: "Ubica a la usuaria/o en una posición segura y cómoda", medio: "Observación y Entrevista a usuaria/o" },
            { name: "Identifica y rotula el material a utilizar", medio: "Observación" },
            { name: "Explica a usuaria el procedimiento a realizar", medio: "Observación" },
            { name: "Realiza la extracción de sangre y utiliza material descartable", medio: "Observación" },
            { name: "Solicita consentimiento informado firmado para pruebas de VIH", medio: "Consentimiento informado" },
            { name: "Define la importancia de cita para entrega de resultados", medio: "Observación" },
            // Procesamiento de muestras (5)
            { name: "Cuenta con procedimientos escritos", medio: "Procedimientos escritos (POE'S)" },
            { name: "Procesa las muestras según pruebas diagnósticas", medio: "Observación y Entrevista a laboratorista" },
            { name: "Cumple con la trazabilidad de las muestras y registra los resultados en libros correspondientes", medio: "Observación y Libros de Registro" },
            { name: "Cumple con los requisitos de embalaje para referencia y traslado de muestra", medio: "Observación, Entrevista a laboratorista y Manual de toma, manejo y envío de muestras (LNS)" },
            { name: "Realiza registro de pruebas", medio: "Observación y Libro de Registro" },
            // Calidad de resultados (3)
            { name: "Control de calidad interno", medio: "Registros" },
            { name: "Control de calidad externo", medio: "Registros" },
            { name: "Aplica las Buenas Prácticas de Laboratorio", medio: "Observación" },
        ];
        for (let i = 0; i < labCriteria.length; i++) {
            const c = labCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), lab.id, c.name, `LAB_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 9 - Bioseguridad (66 criterios)
        const bioseg = standards.find((s) => s.code === "BIOSEG");
        const biosegCriteria = [
            // Lavado de manos (7)
            { name: "Se lava las manos antes y después de cada procedimiento", medio: "Observación" },
            { name: "Uñas cortas sin esmalte, acrílico y sin accesorios", medio: "Observación" },
            { name: "Utiliza agua corriente y jabón líquido", medio: "Observación" },
            { name: "Se frota las manos en la palma, dorso y entre los dedos por 20 segundos como mínimo", medio: "Observación" },
            { name: "Se seca con toalla de papel", medio: "Observación" },
            { name: "Cierra el chorro sin contaminarse las manos (utilizando la toalla de papel)", medio: "Observación" },
            { name: "Utiliza gel antiséptico con alcohol aplicando lavado en seco (si carece de insumos)", medio: "Observación" },
            // Limpieza y descontaminación general (10)
            { name: "Utiliza guantes gruesos para tareas de limpieza y descontaminación", medio: "Observación" },
            { name: "Limpia y descontamina diariamente pisos de consulta externa con hipoclorito 0.01% y registra", medio: "Observación y Bitácora" },
            { name: "Limpia y descontamina diariamente pisos de áreas críticas con hipoclorito 0.1% y registra", medio: "Observación y Bitácora" },
            { name: "Limpia y descontamina diariamente baños con hipoclorito 0.5% y registra", medio: "Observación y Bitácora" },
            { name: "Realiza limpieza de pisos con mecha o toalla húmeda en áreas de atención y críticas y registra", medio: "Observación y Bitácora" },
            { name: "Inicia el proceso de limpieza de las áreas más limpias hacia las más sucias", medio: "Observación y Entrevista a Proveedor/a de Salud" },
            { name: "Lava y descontamina con hipoclorito 0.01% los recipientes de desechos sólidos mínimo una vez por semana", medio: "Observación y Bitácora" },
            { name: "Realiza cambio de sábanas y/o papel en las camillas", medio: "Observación y Bitácora" },
            { name: "Descontamina paredes en clínicas, emergencia y sala de partos y registra", medio: "Observación y Bitácora" },
            { name: "Limpia y desinfecta mobiliario al iniciar y finalizar jornada y cuando sea necesario y registra", medio: "Observación y Bitácora" },
            // Limpieza de instrumentos y equipo (4)
            { name: "Limpia y desinfecta diariamente el equipo médico quirúrgico en las áreas de atención y registra", medio: "Observación y Bitácora" },
            { name: "Descontamina instrumentos quirúrgicos antes de esterilización", medio: "Observación y Entrevista a laboratorista" },
            { name: "Realiza transferencia correcta de instrumentos a esterilización", medio: "Observación" },
            { name: "Registra el proceso de limpieza y desinfección", medio: "Observación y Bitácora" },
            // Esterilización (13)
            { name: "Cuenta con procedimientos escritos de esterilización", medio: "Procedimientos escritos" },
            { name: "Realiza limpieza previa de material antes de esterilizar", medio: "Observación" },
            { name: "Utiliza embalaje apropiado según tipo de material", medio: "Observación y Libro de Registro" },
            { name: "Carga el autoclave correctamente garantizando circulación de vapor", medio: "Observación" },
            { name: "Cumple parámetros de tiempo y temperatura según tipo de carga", medio: "Observación y Libro de Registro" },
            { name: "Utiliza indicadores químicos en cada carga", medio: "Observación y Libro de Registro" },
            { name: "Realiza pruebas de indicadores biológicos según normativa", medio: "Observación y Registros" },
            { name: "Registra cada ciclo de esterilización", medio: "Observación y Libro de Registro" },
            { name: "El método de esterilización cumple parámetros de control según tipo de material y equipo y registra", medio: "Observación y Libro de Registro" },
            { name: "Almacena material esterilizado en condiciones que prevengan contaminación", medio: "Observación" },
            { name: "Respeta tiempos de secado y enfriamiento del material", medio: "Observación" },
            { name: "Identifica y fecha el material esterilizado", medio: "Observación" },
            { name: "Cuenta con trazabilidad del proceso de esterilización", medio: "Observación y Libro de Registro" },
            // Equipo de protección personal (8)
            { name: "En consulta externa y emergencia: médico utiliza bata, enfermería uniforme según reglamento", medio: "Observación" },
            { name: "En partos: gorro, mascarilla, guantes estériles, bata, cubre zapatos, traje área verde", medio: "Observación" },
            { name: "En laboratorio: bata manga larga y guantes para procedimientos", medio: "Observación" },
            { name: "En laboratorio para Baciloscopias: lentes protectores, guantes y mascarilla N95", medio: "Observación" },
            { name: "En esterilización: turbante", medio: "Observación" },
            { name: "Para manejo de desechos: bata gruesa, guantes industriales, mascarilla, botas", medio: "Observación" },
            { name: "En lavandería: delantal impermeable, guantes industriales, botas impermeables", medio: "Observación" },
            { name: "Aplica protocolo en caso de accidente laboral", medio: "Protocolo" },
            // Manejo y lavado de ropa (5)
            { name: "Clasifica la ropa contaminada y no contaminada", medio: "Observación" },
            { name: "Deposita la ropa en bolsas sin exceder 3/4 de capacidad", medio: "Observación" },
            { name: "Rotula bolsa roja como potencialmente infeccioso y transporta en recipientes herméticos", medio: "Observación" },
            { name: "Desinfecta ropa contaminada en hipoclorito 0.5% durante 10 minutos", medio: "Observación" },
            { name: "Realiza enjuague, lavado y secado de la ropa para almacenamiento y distribución", medio: "Observación" },
            // Separación y embalaje de desechos (7)
            { name: "Verifica que los recipientes de desechos estén en buen estado", medio: "Observación y Bitácora" },
            { name: "Clasifica los desechos según normativa", medio: "Observación" },
            { name: "Identifica los recipientes según tipo de desecho", medio: "Observación" },
            { name: "Descarta objetos cortopunzantes en contenedores de seguridad", medio: "Observación" },
            { name: "Cambia contenedores de cortopunzantes cuando están llenos", medio: "Observación" },
            { name: "Sella y rotula las bolsas de desechos correctamente", medio: "Observación" },
            { name: "Ubica los recipientes en los puntos de generación", medio: "Observación" },
            // Recolección y transporte (6)
            { name: "Cuenta con plan de manejo de desechos socializado", medio: "Plan de manejo y conocimiento" },
            { name: "Realiza recolección diaria de desechos", medio: "Observación" },
            { name: "Transporta desechos de forma segura", medio: "Observación" },
            { name: "Cuenta con rutas internas señalizadas", medio: "Ruta señalizada" },
            { name: "Evita recolección en horarios de distribución de material estéril o comidas", medio: "Observación" },
            { name: "Cumple con programación y rutas establecidas", medio: "Observación, Plan y Bitácora" },
            // Almacenamiento temporal (2)
            { name: "Cuenta con área específica señalizada para almacenamiento temporal (centro de acopio)", medio: "Observación, Plan de manejo de desechos" },
            { name: "Almacena desechos sin filtraciones, volteos o rupturas de bolsas y recipientes", medio: "Observación" },
            // Disposición final (4)
            { name: "Entrega desechos comunes al sistema municipal de recolección", medio: "Observación y Entrevista a Proveedor/a" },
            { name: "Cuenta con contrato para disposición final de desechos bioinfecciosos", medio: "Contrato" },
            { name: "Entrega desechos bioinfecciosos y especiales a empresa contratada", medio: "Bitácora" },
            { name: "Cuenta con incinerador o relleno sanitario debidamente aprobado", medio: "Observación, Plan, Aprobación MARN" },
        ];
        for (let i = 0; i < biosegCriteria.length; i++) {
            const c = biosegCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), bioseg.id, c.name, `BIOSEG_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Criterios reales del Estándar 10 - Infraestructura (8 criterios)
        const infra = standards.find((s) => s.code === "INFRA");
        const infraCriteria = [
            { name: "Los espacios físicos permiten la movilización interna del personal y usuarios (separar área administrativa y de atención)", medio: "Observación" },
            { name: "La distribución de los ambientes es acorde al flujo para la atención", medio: "Observación" },
            { name: "Las paredes, pisos, techos, puertas y ventanas son seguros y se encuentran en buen estado", medio: "Observación" },
            { name: "Iluminación interna y externa en buen estado", medio: "Observación" },
            { name: "Ventilación de acuerdo al área de atención", medio: "Observación" },
            { name: "Sanitarios para usuarias/os en buen estado y funcionando (separados)", medio: "Observación" },
            { name: "Abastecimiento de agua potable suficiente y apta para consumo humano, para su funcionamiento", medio: "Observación" },
            { name: "Cuenta con un sistema de telecomunicaciones (teléfono, internet) funcionando", medio: "Observación" },
        ];
        for (let i = 0; i < infraCriteria.length; i++) {
            const c = infraCriteria[i];
            criteriaStmt.run((0, node_crypto_1.randomUUID)(), infra.id, c.name, `INFRA_C${i + 1}`, null, c.medio, i + 1, now);
        }
        // Todos los estándares ya tienen criterios reales; no hay placeholders
        for (const s of standards) {
            if (s.code === "ADM_REG" || s.code === "EMB" || s.code === "PARTO" || s.code === "PUERP" || s.code === "NEON_CE" || s.code === "LACT_5" || s.code === "CORT_CULT" || s.code === "LAB" || s.code === "BIOSEG" || s.code === "INFRA" || s.code === "EXTRAMUROS" || s.code === "DENGUE")
                continue;
            for (let i = 1; i <= 3; i++) {
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), s.id, `Criterio ${i} - ${s.code}`, `${s.code}_C${i}`, `Criterio de evaluación ${i} para ${s.name}`, null, i, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de ADM_REG (para DBs existentes)
    const admRegRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'ADM_REG'").get();
    if (admRegRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Toda usuaria/o cuenta con admisión y registro completo.", admRegRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(admRegRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(admRegRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(admRegRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const admRegCriteria = [
                { name: "Indaga el motivo de consulta (si existen signos de peligro prioriza la atención)", medio: "Observación" },
                { name: "Solicita carné a usuaria para búsqueda de expediente", medio: "Observación y Carné" },
                { name: "Busca expediente clínico si es re-consulta", medio: "Observación" },
                { name: "Elabora expediente clínico si es primera consulta", medio: "Expediente Clínico" },
                { name: "Entrega carné a usuaria (si es primera consulta)", medio: "Carné" },
                { name: "Orienta a usuaria sobre la importancia de llevar carné a su control de citas", medio: "Observación" },
                { name: "Orienta para que se dirija a la clínica correspondiente", medio: "Observación" },
                { name: "Traslada expedientes a clínica correspondiente", medio: "Observación" },
                { name: "Recopila y archiva los expedientes utilizados en consulta", medio: "Observación" },
                { name: "Resguarda los expedientes ordenadamente en archivos con llave", medio: "Observación" },
                { name: "Acceso a expedientes durante el horario de atención", medio: "Archivo" },
                { name: "Entrega expedientes utilizados al responsable de archivo", medio: "Observación y Entrevista a proveedor" },
            ];
            for (let i = 0; i < admRegCriteria.length; i++) {
                const c = admRegCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), admRegRow.id, c.name, `ADM_REG_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de EMB - Durante el Embarazo (51 criterios)
    const embRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'EMB'").get();
    if (embRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Durante el embarazo: evaluación inicial, atención prenatal, orientación, tratamiento, suplementación y vacunación.", embRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(embRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(embRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(embRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const embCriteria = [
                { name: "Identifica signos y síntomas de peligro y prioriza su atención con el proveedor de la consulta", medio: "Observación" },
                { name: "Evalúa signos vitales (presión arterial, temperatura, pulso, respiración)", medio: "Observación y Expediente Clínico" },
                { name: "Realiza control de peso y talla. (Si es antes de las 12 semanas, medición de circunferencia media de brazo)", medio: "Observación" },
                { name: "Registra la información en documentación correspondiente", medio: "Expediente Clínico" },
                { name: "Refiere a la clínica correspondiente", medio: "Observación" },
                { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
                { name: "Informa a la usuaria el procedimiento a realizar", medio: "Observación y Entrevista a usuaria" },
                { name: "Determina edad gestacional por fecha de última regla (FUR) o altura uterina", medio: "Observación y Expediente Clínico" },
                { name: "Identifica presentación fetal de las 36 semanas en adelante", medio: "Observación y Expediente Clínico" },
                { name: "Evalúa frecuencia cardiaca fetal (FCF) de las 20 semanas en adelante", medio: "Observación y Expediente Clínico" },
                { name: "Activa Código Rojo si el caso lo amerita", medio: "Hoja de seguimiento de Código Rojo" },
                { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Hoja de Referencia y Contrareferencia y Expediente Clínico" },
                { name: "Registra vigilancia de la embarazada (si es primera consulta)", medio: "Ficha de vigilancia/de riesgo obstétrico de la embarazada" },
                { name: "Evalúa estado nutricional y ganancia de peso", medio: "Observación y Expediente Clínico" },
                { name: "Refiere para pruebas de laboratorio, según trimestre de embarazo, en formularios correspondientes con firma y sello del servicio", medio: "Observación, Formularios de laboratorio y Expediente Clínico" },
                { name: "Informa a usuaria resultados de pruebas de laboratorio", medio: "Observación, Expediente Clínico y Entrevista a usuaria" },
                { name: "Prescribe suplementación con hierro, ácido fólico y/o tratamiento según diagnóstico", medio: "Observación, Expediente Clínico, SIGSA 3 C/S" },
                { name: "Orienta sobre la importancia del tratamiento completo y el cumplimiento de las dosis recomendadas", medio: "Observación y Entrevista a usuaria" },
                { name: "Revisa carné y ordena vacuna Td y Tdap", medio: "Observación y Carné" },
                { name: "Realiza controles prenatales y evaluación nutricional. (Si se capta antes de las 12 semanas de embarazo y su seguimiento)", medio: "Expediente Clínico" },
                { name: "Refiere para evaluación odontológica al menos dos veces durante su control prenatal", medio: "Expediente Clínico" },
                { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Carné, Expediente Clínico, SIGSA 3 C/S" },
                { name: "Indaga si tiene dudas", medio: "Observación" },
                { name: "Refiere a la clínica correspondiente", medio: "Observación" },
                { name: "Importancia de los cuatro controles pre-natales", medio: "Observación y Expediente Clínico" },
                { name: "Signos y síntomas de peligro durante el embarazo", medio: "Observación y Expediente Clínico" },
                { name: "Importancia del control post-parto", medio: "Observación y Expediente Clínico" },
                { name: "Alimentación durante el embarazo y uso de micronutrientes", medio: "Observación y Expediente Clínico" },
                { name: "Plan de parto", medio: "Observación y Expediente Clínico" },
                { name: "Plan de emergencia familiar", medio: "Observación y Expediente Clínico" },
                { name: "Plan de emergencia comunitario", medio: "Observación y Expediente Clínico" },
                { name: "Lactancia materna exclusiva", medio: "Observación y Expediente Clínico" },
                { name: "Planificación familiar", medio: "Observación y Expediente Clínico" },
                { name: "Oferta detección temprana de cáncer de cérvix, mediante Papanicolaou o IVAA", medio: "Observación y Libro de Consejería" },
                { name: "Pre y post prueba de VIH y Sífilis (Identificación de riesgos, consentimiento informado, resultado)", medio: "Observación y Libro de Consejería" },
                { name: "Entrega dosis completas del medicamento", medio: "Observación, Receta, SIGSA 4 C/S" },
                { name: "Explica dosis, horarios y efectos del tratamiento", medio: "Observación" },
                { name: "Verifica si comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
                { name: "Registra medicamento entregado y no entregado", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
                { name: "Solicita firma o huella digital (si se entrega medicamento)", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
                { name: "Hace énfasis en importancia de próxima cita", medio: "Observación y Carné" },
                { name: "Entrega sulfato ferroso (2 tabletas cada 8 días). (24 tab)", medio: "SIGSA 4 C/S" },
                { name: "Entrega ácido fólico (1 tableta cada 8 días). (12 tab)", medio: "SIGSA 4 C/S" },
                { name: "Explica uso correcto de suplementos", medio: "Observación y Entrevista a usuaria" },
                { name: "Verifica si comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
                { name: "Registra suplemento entregado y no entregado", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
                { name: "Solicita firma o huella digital (si se entrega suplemento)", medio: "Observación, SIGSA 4 C/S y Registro Diario de Demanda" },
                { name: "Hace énfasis en importancia de próxima cita", medio: "Observación y Carné" },
                { name: "Revisa carné", medio: "Observación" },
                { name: "Administra biológico (Td, Tdap)", medio: "Observación y Carné" },
                { name: "Registra la información en documentación correspondiente", medio: "Carné y SIGSA 5b" },
            ];
            for (let i = 0; i < embCriteria.length; i++) {
                const c = embCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), embRow.id, c.name, `EMB_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de PARTO - Durante el Parto (28 criterios)
    const partoRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'PARTO'").get();
    if (partoRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Durante el parto: evaluación integral, partograma, y atención neonatal en el nacimiento.", partoRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(partoRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(partoRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(partoRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const partoCriteria = [
                { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
                { name: "Determina edad gestacional por fecha de última regla (FUR) o altura uterina", medio: "Observación y Expediente Clínico" },
                { name: "Identifica presentación fetal", medio: "Observación y Expediente Clínico" },
                { name: "Evalúa frecuencia cardiaca fetal (FCF)", medio: "Observación y Expediente Clínico" },
                { name: "Realiza examen vaginal", medio: "Observación y Expediente Clínico" },
                { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico y Hoja de Referencia y Contrareferencia" },
                { name: "Inicia llenado de partograma", medio: "Partograma" },
                { name: "Registra la información en documentación correspondiente", medio: "Observación y Expediente Clínico" },
                { name: "Registra frecuencia cardíaca fetal (FCF) cada media hora", medio: "Observación, Partograma, Expediente Clínico y Entrevista a proveedor" },
                { name: "Realiza manejo de acuerdo a la desviación detectada de la curva", medio: "Hoja de seguimiento de Código Rojo" },
                { name: "Activa Código Rojo si el caso lo amerita", medio: "Expediente Clínico y Hoja de Referencia y Contrareferencia" },
                { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico y Partograma" },
                { name: "Limpia vías aéreas en caso necesario", medio: "Observación y Expediente Clínico" },
                { name: "Seca al neonato con ropa limpia en forma cefalocaudal", medio: "Observación y Expediente Clínico" },
                { name: "Valora APGAR en el primer minuto y a los cinco minutos", medio: "Observación y Expediente Clínico" },
                { name: "Pinza cordón umbilical hasta que deje de pulsar (1 a 3 minutos)", medio: "Observación y Expediente Clínico" },
                { name: "Pesa (si no dispone de balanza, mide perímetro braquial utilizando cinta de Shakir), mide longitud y perímetro cefálico", medio: "Observación y Expediente Clínico" },
                { name: "Evalúa edad gestacional por método Capurro", medio: "Observación y Expediente Clínico" },
                { name: "Verifica signos y síntomas de peligro durante las primeras 24 horas de nacido", medio: "Observación y Expediente Clínico" },
                { name: "Aplica vitamina K (1mg) en recién nacido a término en cara anterior del muslo o 0.5 mg en recién nacido con peso menor de 1,500 gramos", medio: "Observación y Expediente Clínico" },
                { name: "Administra antibiótico profiláctico ocular", medio: "Observación y Expediente Clínico" },
                { name: "Administra antibiótico profiláctico vulvar", medio: "Observación y Expediente Clínico" },
                { name: "Administra vacuna Hepatitis B durante las primeras 24 hrs de vida", medio: "Expediente Clínico, Carné de la Niña/o" },
                { name: "Administra vacuna BCG", medio: "Expediente Clínico, Carné de la Niña/o" },
                { name: "Coloca pulsera de identificación", medio: "Observación y Expediente Clínico" },
                { name: "Promueve el inicio de lactancia materna durante la primera media hora de vida (calostro)", medio: "Observación y Entrevista a usuaria" },
                { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico, Hoja de Referencia y Contrareferencia" },
                { name: "Registra la información en documentación correspondiente", medio: "Libro de nacimientos, Expediente Clínico, Carné y Cuaderno de la niña y el niño (SIGSA 5a), SIGSA 3 C/S, SIGSA 4 C/S" },
            ];
            for (let i = 0; i < partoCriteria.length; i++) {
                const c = partoCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), partoRow.id, c.name, `PARTO_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de PUERP - Durante el Puerperio Ambulatorio (23 criterios)
    const puerpRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'PUERP'").get();
    if (puerpRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Durante el puerperio ambulatorio: evaluación inicial, control del puerperio, tratamiento y orientación.", puerpRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(puerpRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(puerpRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(puerpRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const puerpCriteria = [
                { name: "Identifica signos y síntomas de peligro y prioriza su atención con el proveedor de la consulta", medio: "Observación y Expediente Clínico" },
                { name: "Evalúa signos vitales (presión arterial, temperatura, pulso, respiración)", medio: "Observación y Expediente Clínico" },
                { name: "Realiza control de peso y talla", medio: "Expediente Clínico" },
                { name: "Registra la información en documentación correspondiente", medio: "Expediente Clínico" },
                { name: "Refiere a usuaria a la clínica correspondiente", medio: "Observación" },
                { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
                { name: "Informa a usuaria el procedimiento a realizar", medio: "Observación" },
                { name: "Estabiliza y refiere a un servicio de mayor capacidad resolutiva si el caso lo amerita", medio: "Expediente Clínico y Hoja de Referencia y Contrareferencia" },
                { name: "Indaga si recibió control del puerperio, durante la primera semana", medio: "Observación y Expediente Clínico" },
                { name: "Realiza papanicolaou o IVAA después de los 40 días si no se lo ha realizado", medio: "Expediente Clínico" },
                { name: "Evalúa presencia de anemia", medio: "Observación y Expediente Clínico" },
                { name: "Refiere para pruebas de laboratorio, según diagnóstico, en formularios correspondientes con firma y sello del servicio", medio: "Observación, Formularios de laboratorio y Expediente Clínico" },
                { name: "Prescribe suplementación con hierro, ácido fólico y/o tratamiento según diagnóstico", medio: "Expediente Clínico, SIGSA 3 C/S" },
                { name: "Evalúa estado emocional de la usuaria", medio: "Observación y Expediente Clínico" },
                { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Expediente Clínico y SIGSA 3 C/S" },
                { name: "Indaga si tiene dudas", medio: "Observación" },
                { name: "Refiere a la clínica correspondiente", medio: "Observación" },
                { name: "Entrega dosis completas del medicamento", medio: "Observación, Receta, SIGSA 4 C/S" },
                { name: "Explica dosis, horarios y efectos del tratamiento", medio: "Observación" },
                { name: "Verifica si la usuaria comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
                { name: "Registra medicamento entregado y no entregado", medio: "Observación y SIGSA 4 C/S" },
                { name: "Solicita firma o huella digital de usuaria (si se entrega medicamento)", medio: "Observación y SIGSA 4 C/S" },
                { name: "Recuerda próxima cita", medio: "Observación y Carné" },
            ];
            for (let i = 0; i < puerpCriteria.length; i++) {
                const c = puerpCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), puerpRow.id, c.name, `PUERP_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de NEON_CE - Neonatal en Consulta Externa (15 criterios)
    const neonCeRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'NEON_CE'").get();
    if (neonCeRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Neonato en consulta externa: orientación preventiva, tratamiento y control.", neonCeRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(neonCeRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(neonCeRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(neonCeRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const neonCeCriteria = [
                { name: "Monitoreo del crecimiento y vigilancia del desarrollo", medio: "Observación y Expediente Clínico" },
                { name: "Signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
                { name: "Plan de emergencia familiar", medio: "Observación y Expediente Clínico" },
                { name: "Plan de emergencia comunitario", medio: "Observación y Expediente Clínico" },
                { name: "10 pasos para una lactancia materna eficaz", medio: "Observación y Expediente Clínico" },
                { name: "Cuidados del cordón umbilical", medio: "Observación y Expediente Clínico" },
                { name: "Técnica madre canguro/prematuros (< 2,500 gr.)", medio: "Observación y Expediente Clínico" },
                { name: "Enfermedades prevenibles por vacuna", medio: "Observación y Expediente Clínico" },
                { name: "Cuidados post-vacunación BCG", medio: "Observación y Expediente Clínico" },
                { name: "Entrega dosis completas del medicamento", medio: "Observación, Receta y SIGSA 4 C/S" },
                { name: "Explica dosis y horarios del tratamiento", medio: "Observación" },
                { name: "Verifica si la madre o responsable comprendió la explicación", medio: "Observación y Entrevista a usuaria" },
                { name: "Registra medicamento entregado y no entregado", medio: "SIGSA 4 C/S" },
                { name: "Solicita firma de la madre o responsable (si se entrega medicamento)", medio: "Observación y SIGSA 4 C/S" },
                { name: "Recuerda próxima cita", medio: "Observación y Carné de niña/o" },
            ];
            for (let i = 0; i < neonCeCriteria.length; i++) {
                const c = neonCeCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), neonCeRow.id, c.name, `NEON_CE_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de LACT_5 - Niños 29 días a menores de 5 años (41 criterios)
    const lact5Row = exports.db.prepare("SELECT id FROM standards WHERE code = 'LACT_5'").get();
    if (lact5Row) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Niñas/os 29 días a menores de 5 años: evaluación, monitoreo, atención integral, orientación y vacunación.", lact5Row.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(lact5Row.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(lact5Row.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(lact5Row.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const lact5Criteria = [
                { name: "Identifica signos y síntomas de peligro y prioriza su atención", medio: "Observación y Expediente Clínico" },
                { name: "Evalúa signos vitales (temperatura, pulso, respiración)", medio: "Observación y Expediente Clínico" },
                { name: "Pesa y mide longitud (< 2 años) o talla (≥ 2 años)", medio: "Expediente Clínico" },
                { name: "Registra la información en documentación correspondiente", medio: "Expediente Clínico" },
                { name: "Refiere a la clínica correspondiente", medio: "Observación" },
                { name: "Revisa carné", medio: "Observación" },
                { name: "Monitorea crecimiento (peso, longitud/talla y perímetro cefálico) según edad", medio: "Observación, Expediente Clínico, Carné y Cuaderno (SIGSA 5a)" },
                { name: "Clasifica estado nutricional", medio: "Observación" },
                { name: "Explica el estado nutricional del niño/a", medio: "Observación" },
                { name: "Entrega suplementación con micronutrientes a niños 6 meses a menores de 5 años", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
                { name: "Entrega zinc a niños/as 6 meses a menores de 5 años por retardo de crecimiento", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
                { name: "Verifica esquema de vacunación", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
                { name: "Administra Vitamina A desde 6 meses a menor de 1 año (dosis única)", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
                { name: "Administra desparasitante a niños 1 año a menores de 5 años cada 6 meses", medio: "Observación, Carné y Cuaderno (SIGSA 5a), SIGSA 4 C/S" },
                { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Carné y Cuaderno (SIGSA 5a), SIGSA 5 DA" },
                { name: "Refiere a la clínica correspondiente si es necesario", medio: "Observación y Cuaderno (SIGSA 5a)" },
                { name: "Verifica signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
                { name: "Informa a la madre o responsable el procedimiento a realizar", medio: "Observación" },
                { name: "Evalúa estado nutricional y desarrollo", medio: "Observación y Expediente Clínico" },
                { name: "Clasifica estado nutricional del niño/a", medio: "Observación y Expediente Clínico" },
                { name: "Prescribe suplementación y/o tratamiento según diagnóstico", medio: "Observación y Expediente Clínico" },
                { name: "Refiere para pruebas de laboratorio según diagnóstico, en formularios correspondientes con firma y sello del servicio", medio: "Observación, Formularios de laboratorio y Expediente Clínico" },
                { name: "Informa resultados de pruebas de laboratorio", medio: "Observación y Expediente Clínico" },
                { name: "Revisa carné de vacunación", medio: "Observación y Carné" },
                { name: "Refiere para evaluación odontológica", medio: "Expediente Clínico" },
                { name: "Registra la información en documentación correspondiente y define siguiente cita", medio: "Expediente Clínico y SIGSA 3 C/S" },
                { name: "Refiere a la clínica correspondiente", medio: "Observación" },
                { name: "Alimentación complementaria y lactancia", medio: "Observación y Expediente Clínico" },
                { name: "Signos y síntomas de peligro", medio: "Observación y Expediente Clínico" },
                { name: "Higiene y cuidados del niño/a", medio: "Observación y Expediente Clínico" },
                { name: "Importancia del control de crecimiento", medio: "Observación y Expediente Clínico" },
                { name: "Prevención de anemia", medio: "Observación y Expediente Clínico" },
                { name: "Desarrollo psicomotor", medio: "Observación y Expediente Clínico" },
                { name: "Plan de emergencia familiar", medio: "Observación y Expediente Clínico" },
                { name: "Enfermedades prevenibles por vacuna", medio: "Observación y Expediente Clínico" },
                { name: "Prevención de accidentes", medio: "Observación y Expediente Clínico" },
                { name: "Cuidados en el hogar", medio: "Observación y Expediente Clínico" },
                { name: "Importancia de próxima cita", medio: "Observación y Expediente Clínico" },
                { name: "Revisa carné", medio: "Observación" },
                { name: "Administra biológico según esquema de vacunación", medio: "Observación y Carné de niña/o" },
                { name: "Registra la información en documentación correspondiente", medio: "Carné y Cuaderno de la niña y el niño (SIGSA 5a)" },
            ];
            for (let i = 0; i < lact5Criteria.length; i++) {
                const c = lact5Criteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), lact5Row.id, c.name, `LACT_5_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de CORT_CULT - Cortesía y Pertinencia Cultural (13 criterios)
    const cortCultRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'CORT_CULT'").get();
    if (cortCultRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Normas de cortesía (criterios 1–8) y pertinencia cultural (9–13), según normas.", cortCultRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(cortCultRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(cortCultRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(cortCultRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const cortCultCriteria = [
                { name: "Saluda con respeto y en tono cordial a la usuaria/o", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Se presenta con su nombre y cargo", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Llama a la usuaria/o por su nombre", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Informa el procedimiento a realizar", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Cumple criterios de privacidad durante el proceso de atención", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Permite el ingreso de un acompañante si la usuaria lo solicita", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Realiza entrevista de satisfacción de usuaria/o", medio: "Observación y Formato de Entrevista" },
                { name: "Existe buzón de sugerencias para la usuaria/o", medio: "Buzón de sugerencias" },
                { name: "Atiende a la usuaria/o en su idioma materno o solicita intérprete", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Respeta la cosmovisión de cada usuaria/o", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Permite que la usuaria elija la posición en la cual desea que su parto sea atendido", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Respeta el deseo de la usuaria de ser atendida por un proveedor de su mismo sexo (si el servicio tiene la capacidad)", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Permite el uso de elementos terapéuticos adecuados a la cultura", medio: "Observación y Entrevista a usuaria/o" },
            ];
            for (let i = 0; i < cortCultCriteria.length; i++) {
                const c = cortCultCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), cortCultRow.id, c.name, `CORT_CULT_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de LAB - Laboratorio (23 criterios)
    const labRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'LAB'").get();
    if (labRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Laboratorio: pruebas básicas, toma de muestras, procesamiento y calidad.", labRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(labRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(labRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(labRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const labCriteria = [
                { name: "Examen de orina", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "HB/HT (Hemoglobina/Hematocrito)", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "Glicemia", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "Grupo y Rh", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "Hematología", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "Prueba de VIH", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "VDRL o RPR", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "Examen de heces", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "Gota Gruesa", medio: "Observación, Producción y Entrevista a laboratorista" },
                { name: "Ubica a la usuaria/o en una posición segura y cómoda", medio: "Observación y Entrevista a usuaria/o" },
                { name: "Identifica y rotula el material a utilizar", medio: "Observación" },
                { name: "Explica a usuaria el procedimiento a realizar", medio: "Observación" },
                { name: "Realiza la extracción de sangre y utiliza material descartable", medio: "Observación" },
                { name: "Solicita consentimiento informado firmado para pruebas de VIH", medio: "Consentimiento informado" },
                { name: "Define la importancia de cita para entrega de resultados", medio: "Observación" },
                { name: "Cuenta con procedimientos escritos", medio: "Procedimientos escritos (POE'S)" },
                { name: "Procesa las muestras según pruebas diagnósticas", medio: "Observación y Entrevista a laboratorista" },
                { name: "Cumple con la trazabilidad de las muestras y registra los resultados en libros correspondientes", medio: "Observación y Libros de Registro" },
                { name: "Cumple con los requisitos de embalaje para referencia y traslado de muestra", medio: "Observación, Entrevista a laboratorista y Manual de toma, manejo y envío de muestras (LNS)" },
                { name: "Realiza registro de pruebas", medio: "Observación y Libro de Registro" },
                { name: "Control de calidad interno", medio: "Registros" },
                { name: "Control de calidad externo", medio: "Registros" },
                { name: "Aplica las Buenas Prácticas de Laboratorio", medio: "Observación" },
            ];
            for (let i = 0; i < labCriteria.length; i++) {
                const c = labCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), labRow.id, c.name, `LAB_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: actualizar descripción y criterios de BIOSEG - Bioseguridad (66 criterios)
    const biosegRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'BIOSEG'").get();
    if (biosegRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("Bioseguridad: lavado de manos, limpieza, esterilización, EPP, ropa, manejo de desechos.", biosegRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(biosegRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(biosegRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(biosegRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const biosegMigCriteria = [
                { name: "Se lava las manos antes y después de cada procedimiento", medio: "Observación" },
                { name: "Uñas cortas sin esmalte, acrílico y sin accesorios", medio: "Observación" },
                { name: "Utiliza agua corriente y jabón líquido", medio: "Observación" },
                { name: "Se frota las manos en la palma, dorso y entre los dedos por 20 segundos como mínimo", medio: "Observación" },
                { name: "Se seca con toalla de papel", medio: "Observación" },
                { name: "Cierra el chorro sin contaminarse las manos (utilizando la toalla de papel)", medio: "Observación" },
                { name: "Utiliza gel antiséptico con alcohol aplicando lavado en seco (si carece de insumos)", medio: "Observación" },
                { name: "Utiliza guantes gruesos para tareas de limpieza y descontaminación", medio: "Observación" },
                { name: "Limpia y descontamina diariamente pisos de consulta externa con hipoclorito 0.01% y registra", medio: "Observación y Bitácora" },
                { name: "Limpia y descontamina diariamente pisos de áreas críticas con hipoclorito 0.1% y registra", medio: "Observación y Bitácora" },
                { name: "Limpia y descontamina diariamente baños con hipoclorito 0.5% y registra", medio: "Observación y Bitácora" },
                { name: "Realiza limpieza de pisos con mecha o toalla húmeda en áreas de atención y críticas y registra", medio: "Observación y Bitácora" },
                { name: "Inicia el proceso de limpieza de las áreas más limpias hacia las más sucias", medio: "Observación y Entrevista a Proveedor/a de Salud" },
                { name: "Lava y descontamina con hipoclorito 0.01% los recipientes de desechos sólidos mínimo una vez por semana", medio: "Observación y Bitácora" },
                { name: "Realiza cambio de sábanas y/o papel en las camillas", medio: "Observación y Bitácora" },
                { name: "Descontamina paredes en clínicas, emergencia y sala de partos y registra", medio: "Observación y Bitácora" },
                { name: "Limpia y desinfecta mobiliario al iniciar y finalizar jornada y cuando sea necesario y registra", medio: "Observación y Bitácora" },
                { name: "Limpia y desinfecta diariamente el equipo médico quirúrgico en las áreas de atención y registra", medio: "Observación y Bitácora" },
                { name: "Descontamina instrumentos quirúrgicos antes de esterilización", medio: "Observación y Entrevista a laboratorista" },
                { name: "Realiza transferencia correcta de instrumentos a esterilización", medio: "Observación" },
                { name: "Registra el proceso de limpieza y desinfección", medio: "Observación y Bitácora" },
                { name: "Cuenta con procedimientos escritos de esterilización", medio: "Procedimientos escritos" },
                { name: "Realiza limpieza previa de material antes de esterilizar", medio: "Observación" },
                { name: "Utiliza embalaje apropiado según tipo de material", medio: "Observación y Libro de Registro" },
                { name: "Carga el autoclave correctamente garantizando circulación de vapor", medio: "Observación" },
                { name: "Cumple parámetros de tiempo y temperatura según tipo de carga", medio: "Observación y Libro de Registro" },
                { name: "Utiliza indicadores químicos en cada carga", medio: "Observación y Libro de Registro" },
                { name: "Realiza pruebas de indicadores biológicos según normativa", medio: "Observación y Registros" },
                { name: "Registra cada ciclo de esterilización", medio: "Observación y Libro de Registro" },
                { name: "El método de esterilización cumple parámetros de control según tipo de material y equipo y registra", medio: "Observación y Libro de Registro" },
                { name: "Almacena material esterilizado en condiciones que prevengan contaminación", medio: "Observación" },
                { name: "Respeta tiempos de secado y enfriamiento del material", medio: "Observación" },
                { name: "Identifica y fecha el material esterilizado", medio: "Observación" },
                { name: "Cuenta con trazabilidad del proceso de esterilización", medio: "Observación y Libro de Registro" },
                { name: "En consulta externa y emergencia: médico utiliza bata, enfermería uniforme según reglamento", medio: "Observación" },
                { name: "En partos: gorro, mascarilla, guantes estériles, bata, cubre zapatos, traje área verde", medio: "Observación" },
                { name: "En laboratorio: bata manga larga y guantes para procedimientos", medio: "Observación" },
                { name: "En laboratorio para Baciloscopias: lentes protectores, guantes y mascarilla N95", medio: "Observación" },
                { name: "En esterilización: turbante", medio: "Observación" },
                { name: "Para manejo de desechos: bata gruesa, guantes industriales, mascarilla, botas", medio: "Observación" },
                { name: "En lavandería: delantal impermeable, guantes industriales, botas impermeables", medio: "Observación" },
                { name: "Aplica protocolo en caso de accidente laboral", medio: "Protocolo" },
                { name: "Clasifica la ropa contaminada y no contaminada", medio: "Observación" },
                { name: "Deposita la ropa en bolsas sin exceder 3/4 de capacidad", medio: "Observación" },
                { name: "Rotula bolsa roja como potencialmente infeccioso y transporta en recipientes herméticos", medio: "Observación" },
                { name: "Desinfecta ropa contaminada en hipoclorito 0.5% durante 10 minutos", medio: "Observación" },
                { name: "Realiza enjuague, lavado y secado de la ropa para almacenamiento y distribución", medio: "Observación" },
                { name: "Verifica que los recipientes de desechos estén en buen estado", medio: "Observación y Bitácora" },
                { name: "Clasifica los desechos según normativa", medio: "Observación" },
                { name: "Identifica los recipientes según tipo de desecho", medio: "Observación" },
                { name: "Descarta objetos cortopunzantes en contenedores de seguridad", medio: "Observación" },
                { name: "Cambia contenedores de cortopunzantes cuando están llenos", medio: "Observación" },
                { name: "Sella y rotula las bolsas de desechos correctamente", medio: "Observación" },
                { name: "Ubica los recipientes en los puntos de generación", medio: "Observación" },
                { name: "Cuenta con plan de manejo de desechos socializado", medio: "Plan de manejo y conocimiento" },
                { name: "Realiza recolección diaria de desechos", medio: "Observación" },
                { name: "Transporta desechos de forma segura", medio: "Observación" },
                { name: "Cuenta con rutas internas señalizadas", medio: "Ruta señalizada" },
                { name: "Evita recolección en horarios de distribución de material estéril o comidas", medio: "Observación" },
                { name: "Cumple con programación y rutas establecidas", medio: "Observación, Plan y Bitácora" },
                { name: "Cuenta con área específica señalizada para almacenamiento temporal (centro de acopio)", medio: "Observación, Plan de manejo de desechos" },
                { name: "Almacena desechos sin filtraciones, volteos o rupturas de bolsas y recipientes", medio: "Observación" },
                { name: "Entrega desechos comunes al sistema municipal de recolección", medio: "Observación y Entrevista a Proveedor/a" },
                { name: "Cuenta con contrato para disposición final de desechos bioinfecciosos", medio: "Contrato" },
                { name: "Entrega desechos bioinfecciosos y especiales a empresa contratada", medio: "Bitácora" },
                { name: "Cuenta con incinerador o relleno sanitario debidamente aprobado", medio: "Observación, Plan, Aprobación MARN" },
            ];
            for (let i = 0; i < biosegMigCriteria.length; i++) {
                const c = biosegMigCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), biosegRow.id, c.name, `BIOSEG_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: estandar BIOSEG (1-10) con split correcto de "Manejo de desechos" (7-10)
    // Para que el texto de la columna "Estándar" coincida con el Excel ministerial (como en la imagen).
    try {
        exports.db.exec("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY)");
        const hasBioseg = exports.db.prepare("SELECT 1 FROM standards WHERE code = 'BIOSEG'").get();
        const already = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'bioseg_estandar_texts_v1'").get();
        if (hasBioseg && !already) {
            const biosegId = exports.db.prepare("SELECT id FROM standards WHERE code = 'BIOSEG'").get().id;
            const critCols = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            if (critCols.some((c) => c.name === "estandar") && critCols.some((c) => c.name === "sort_order")) {
                const u = (text, from, to) => {
                    exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN ? AND ?").run(text, biosegId, from, to);
                };
                // 1-6 (secciones principales)
                u("1. El personal practica el lavado de manos con la técnica correcta.", 1, 7);
                u("2. El personal realiza las actividades de limpieza y descontaminación correcta.", 8, 17);
                u("3. El personal realiza las actividades de limpieza y descontaminación correctamente.", 18, 21);
                u("4. El personal cumple los lineamientos específicos del proceso de esterilización.", 22, 34);
                u("5. El personal utiliza el equipo básico de protección.", 35, 42);
                u("6. El personal cumple con la norma de descontaminación y desinfección para el lavado de ropa.", 43, 47);
                // 7-10 (desechos)
                u("7. El personal separa y realiza embalaje de los desechos, según reglamento.", 48, 54);
                u("8. El personal recolecta y transporta los desechos, según reglamento.", 55, 60);
                u("9. El personal almacena temporalmente los desechos, según reglamento.", 61, 62);
                u("10. El personal realiza la disposición final de los desechos, según reglamento.", 63, 66);
                exports.db.prepare("INSERT OR IGNORE INTO _migrations (id) VALUES ('bioseg_estandar_texts_v1')").run();
                console.log("[db] BIOSEG: estandar textos 1-10 aplicados");
            }
        }
    }
    catch (e) {
        console.warn("Migración bioseg_estandar_texts_v1:", e);
    }
    // Migración: texto oficial estándar 1 — Infraestructura (todos los criterios comparten el mismo bloque)
    try {
        exports.db.exec("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY)");
        const alreadyInfra = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'infra_estandar_text_v1'").get();
        const infraStd = exports.db.prepare("SELECT id FROM standards WHERE code = 'INFRA'").get();
        const critColsInfra = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        const hasEstandarCol = critColsInfra.some((c) => c.name === "estandar");
        if (infraStd && hasEstandarCol && !alreadyInfra) {
            const infraEstandar1 = "1. El establecimiento de salud cuenta con infraestructura segura para brindar una atención a la población.";
            exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE standard_id = ?").run(infraEstandar1, infraStd.id);
            exports.db.prepare("INSERT OR IGNORE INTO _migrations (id) VALUES ('infra_estandar_text_v1')").run();
            console.log("[db] INFRA: texto estándar 1 (imagen oficial) aplicado");
        }
    }
    catch (e) {
        console.warn("Migración infra_estandar_text_v1:", e);
    }
    // Migración: CORT_CULT — estándar 1 (criterios 1–8 cortesía) y estándar 2 (9–13 pertinencia cultural)
    try {
        exports.db.exec("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY)");
        const alreadyCc = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'cort_cult_estandar_texts_v1'").get();
        const ccStd = exports.db.prepare("SELECT id FROM standards WHERE code = 'CORT_CULT'").get();
        const critColsCc = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        const hasEstCc = critColsCc.some((c) => c.name === "estandar");
        if (ccStd && hasEstCc && !alreadyCc) {
            const cort1 = "1. Toda usuaria/o es atendida/o con normas de cortesía.";
            const pert2 = "2. Toda usuaria/o es atendida/o con pertinencia cultural, según normas.";
            exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 1 AND 8").run(cort1, ccStd.id);
            exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 9 AND 13").run(pert2, ccStd.id);
            exports.db.prepare("INSERT OR IGNORE INTO _migrations (id) VALUES ('cort_cult_estandar_texts_v1')").run();
            console.log("[db] CORT_CULT: estándares 1 (cortesía) y 2 (pertinencia cultural) aplicados");
        }
    }
    catch (e) {
        console.warn("Migración cort_cult_estandar_texts_v1:", e);
    }
    // Migración: actualizar descripción y criterios de INFRA - Infraestructura (8 criterios)
    const infraRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'INFRA'").get();
    if (infraRow) {
        exports.db.prepare("UPDATE standards SET description = ? WHERE id = ?").run("El establecimiento de salud cuenta con infraestructura segura para brindar una atención a la población.", infraRow.id);
        const critCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(infraRow.id);
        if (critCount.c <= 3) {
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(infraRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(infraRow.id);
            const now = new Date().toISOString();
            const criteriaStmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            const infraCriteria = [
                { name: "Los espacios físicos permiten la movilización interna del personal y usuarios (separar área administrativa y de atención)", medio: "Observación" },
                { name: "La distribución de los ambientes es acorde al flujo para la atención", medio: "Observación" },
                { name: "Las paredes, pisos, techos, puertas y ventanas son seguros y se encuentran en buen estado", medio: "Observación" },
                { name: "Iluminación interna y externa en buen estado", medio: "Observación" },
                { name: "Ventilación de acuerdo al área de atención", medio: "Observación" },
                { name: "Sanitarios para usuarias/os en buen estado y funcionando (separados)", medio: "Observación" },
                { name: "Abastecimiento de agua potable suficiente y apta para consumo humano, para su funcionamiento", medio: "Observación" },
                { name: "Cuenta con un sistema de telecomunicaciones (teléfono, internet) funcionando", medio: "Observación" },
            ];
            for (let i = 0; i < infraCriteria.length; i++) {
                const c = infraCriteria[i];
                criteriaStmt.run((0, node_crypto_1.randomUUID)(), infraRow.id, c.name, `INFRA_C${i + 1}`, null, c.medio, i + 1, now);
            }
        }
    }
    // Migración: estándar DENGUE (criterios desde standards_from_excel.json, alineado a Excel ministerial)
    const dengueRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'DENGUE'").get();
    if (!dengueRow) {
        const now = new Date().toISOString();
        const dengueId = (0, node_crypto_1.randomUUID)();
        exports.db.prepare("INSERT INTO standards (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)").run(dengueId, "Estándares de Calidad para el Manejo de Dengue Sin Signos de Alarma en la Atención Primaria", "DENGUE", "Evaluación del manejo clínico del dengue sin signos de alarma en nivel de baja y mediana complejidad. Viceministerio de Atención Primaria en Salud, Dirección de Redes Integradas, Departamento de Calidad de la Atención.", now);
        const dengueList = loadDengueCriteriaFromStandardsJson();
        const critColsDengueNew = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        const hasEstD = critColsDengueNew.some((c) => c.name === "estandar");
        const hasSecD = critColsDengueNew.some((c) => c.name === "section_header");
        const insertDengueCriteria = (standardId, list) => {
            if (hasEstD && hasSecD) {
                const stmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, estandar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                for (const c of list) {
                    stmt.run((0, node_crypto_1.randomUUID)(), standardId, c.name, `DENGUE_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section ?? null, c.estandar ?? null, now);
                }
            }
            else if (hasSecD) {
                const stmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
                for (const c of list) {
                    stmt.run((0, node_crypto_1.randomUUID)(), standardId, c.name, `DENGUE_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section ?? null, now);
                }
            }
            else {
                const stmt = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
                for (const c of list) {
                    stmt.run((0, node_crypto_1.randomUUID)(), standardId, c.name, `DENGUE_C${c.sort_order}`, null, c.medio || null, c.sort_order, now);
                }
            }
        };
        if (dengueList?.length) {
            insertDengueCriteria(dengueId, dengueList);
        }
        else {
            const fallback = [
                { name: "Registra signos vitales en el expediente clínico (Temperatura, Pulso/Frecuencia cardiaca, Presión arterial, Frecuencia respiratoria)", medio: "Expediente Clínico" },
                { name: "Registra peso y talla", medio: "Expediente Clínico" },
                { name: "Identifica antecedentes médicos y prioriza su atención con el proveedor de la consulta", medio: "Expediente Clínico" },
                { name: "Indaga y describe el motivo de consulta", medio: "Expediente Clínico" },
                { name: "Describe si existen más personas en casa o vecinos con enfermedad similar", medio: "Expediente Clínico/Ficha Vigilancia" },
                { name: "Realiza anamnesis (edad, fecha inicio fiebre, último pico febril, tolerancia oral)", medio: "Expediente Clínico" },
                { name: "Identifica y registra signos de alarma (dolor abdominal, trastorno del sensorio, sangrado mucosa, acumulación líquidos, hepatomegalia, vómitos persistentes, diuresis, antecedentes)", medio: "Expediente Clínico" },
                { name: "Registra examen físico (conciencia Glasgow/Blantyre, hidratación, disnea, auscultación cardiaca y pulmonar, abdomen, sangrado, piel fría, edema, estado nutricional)", medio: "Expediente Clínico" },
                { name: "Si presentó signos de alarma: estabilizó y refirió a establecimiento de mayor capacidad resolutiva con hoja de referencia", medio: "Hoja de Referencia y Expediente Clínico" },
                { name: "Registra ficha de vigilancia epidemiológica integrada (Dengue, Chikungunya y Zika)", medio: "Ficha de vigilancia epidemiológica integrada" },
                { name: "Realizó clasificación de gravedad (Sin signos de alarma, con signos de alarma, Grave)", medio: "Expediente Clínico" },
                { name: "Identifica fase del dengue (febril/crítica/recuperación)", medio: "Expediente Clínico" },
                { name: "Refiere para pruebas de laboratorio según criterio médico", medio: "Formularios de laboratorio y Expediente" },
                { name: "Prescribe tratamiento según guía (acetaminofén, sales de rehidratación oral, dosis y frecuencia)", medio: "Expediente Clínico, SIGSA 3" },
                { name: "Registra cita para monitoreo cada 24 a 48 horas después del descenso de la fiebre", medio: "Expediente Clínico" },
                { name: "Registra plan educacional (reposo, dieta normal, líquidos, medios físicos fiebre, medicamentos)", medio: "Expediente Clínico" },
                { name: "Registra plan educacional sobre signos de alarma para regreso inmediato", medio: "Expediente Clínico" },
                { name: "Registra medicamento (acetaminofén, sales de rehidratación) dosis, frecuencia y si fue entregado o no", medio: "Expediente Clínico, SIGSA 4 C/S" },
                { name: "Solicitó firma o huella digital de madre o responsable (si se entrega medicamento)", medio: "Expediente Clínico" },
            ];
            insertDengueCriteria(dengueId, fallback.map((c, i) => ({ name: c.name, medio: c.medio, sort_order: i + 1, section: null, estandar: null })));
        }
    }
    // Migración: orden de estándares para calificación (1=Durante embarazo, 2=Parto, 3=Puerperio, 4=Consulta externa, 5=Niños lactantes, 6=Dengue, 7=Extramuros, 8=Admisión, 9=Lab, 10=Bioseg, 11=Cortesía, 12=Infra)
    const standardOrder = [
        { code: "EMB", sort: 1 },
        { code: "PARTO", sort: 2 },
        { code: "PUERP", sort: 3 },
        { code: "NEON_CE", sort: 4 },
        { code: "LACT_5", sort: 5 },
        { code: "DENGUE", sort: 6 },
        { code: "EXTRAMUROS", sort: 7 },
        { code: "ADM_REG", sort: 8 },
        { code: "LAB", sort: 9 },
        { code: "BIOSEG", sort: 10 },
        { code: "CORT_CULT", sort: 11 },
        { code: "INFRA", sort: 12 },
    ];
    for (const { code, sort } of standardOrder) {
        exports.db.prepare("UPDATE standards SET sort_order = ? WHERE code = ?").run(sort, code);
    }
    // Crear estándar Extramuros si no existe (el usuario agregará criterios después)
    const extramurosRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'EXTRAMUROS'").get();
    if (!extramurosRow) {
        const now = new Date().toISOString();
        exports.db.prepare("INSERT INTO standards (id, name, code, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)").run((0, node_crypto_1.randomUUID)(), "Estándares de Atención Extramuros", "EXTRAMUROS", "Atención en salud fuera del establecimiento.", 7, now);
    }
    // Migración: actualizar estándar 3 de atención prenatal en consulta (acciones preventivas)
    const embRowForEst3 = exports.db.prepare("SELECT id FROM standards WHERE code = 'EMB'").get();
    if (embRowForEst3) {
        const critCols = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        if (critCols.some((c) => c.name === "estandar")) {
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 25 AND 35 AND (estandar = ? OR estandar IS NULL)`).run("3. Toda embarazada recibe orientación y/o consejería sobre acciones preventivas, según normas.", embRowForEst3.id, "3. Toda embarazada recibe orientación y/o consejería sobre cuidados prenatales, según normas.");
            // Post-consulta: estándares 4, 5, 6
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 36 AND 41`).run("4. Toda embarazada recibe tratamiento prescrito y orientación farmacoterapéutica.", embRowForEst3.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 42 AND 48`).run("5. Toda embarazada recibe suplementación, según normas.", embRowForEst3.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 49 AND 51`).run("6. A toda embarazada se le administra biológico según esquema de vacunación.", embRowForEst3.id);
        }
    }
    // Migración: actualizar estándares de Labor y Parto (PARTO) - 5 estándares
    const partoRowEncam = exports.db.prepare("SELECT id FROM standards WHERE code = 'PARTO'").get();
    if (partoRowEncam) {
        const critColsEncam = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        if (critColsEncam.some((c) => c.name === "estandar")) {
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 1 AND 8`).run("1. Toda embarazada con trabajo de parto recibe una evaluación integral según normas.", partoRowEncam.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 9 AND 14`).run("2. A toda embarazada con trabajo de parto se le debe llenar el partograma.", partoRowEncam.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 15 AND 18`).run("3. Toma decisiones en base a desviaciones del partograma.", partoRowEncam.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 19 AND 22`).run("4. Se realiza Manejo Activo de la Tercera Etapa del Parto (MATEP).", partoRowEncam.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 23 AND 30`).run("5. Toda mujer en el puerperio inmediato recibe atención y monitoreo de signos de peligro según normas.", partoRowEncam.id);
            // Atención integral neonatal durante el nacimiento (sort_order 31+ en PARTO)
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order >= 31`).run("1. Todo neonato recibe atención integral durante el nacimiento, según normas.", partoRowEncam.id);
        }
    }
    // Migración: actualizar estándares de Puerperio Ambulatorio (PUERP) - 6 estándares
    const puerpRowForEst = exports.db.prepare("SELECT id FROM standards WHERE code = 'PUERP'").get();
    if (puerpRowForEst) {
        const critColsPuerp = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        if (critColsPuerp.some((c) => c.name === "estandar")) {
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 1 AND 5`).run("1. Toda mujer recibe evaluación inicial, según normas.", puerpRowForEst.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 6 AND 17`).run("2. A toda mujer se le realiza control del puerperio según normas.", puerpRowForEst.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 18 AND 25`).run("3. Toda mujer recibe orientación sobre acciones preventivas, según normas.", puerpRowForEst.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 26 AND 31`).run("4. Toda mujer recibe tratamiento prescrito y orientación farmacoterapéutica.", puerpRowForEst.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 32 AND 38`).run("5. Toda mujer recibe suplementación, según normas.", puerpRowForEst.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 39 AND 41`).run("6. A toda mujer se le administra biológico según esquema de vacunación.", puerpRowForEst.id);
        }
    }
    // Migración: estándares de Atención al neonato en consulta externa (NEON_CE)
    const neonCeRowForEstandar1 = exports.db.prepare("SELECT id FROM standards WHERE code = 'NEON_CE'").get();
    if (neonCeRowForEstandar1) {
        const critColsNeon = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        if (critColsNeon.some((c) => c.name === "estandar")) {
            const neonEstandar1 = "1. Todo neonato recibe evaluación inicial, según normas (a los 7 y a los 28 días de vida).";
            const neonEstandar2 = "2. Todo neonato recibe atención integral, según normas.";
            const neonEstandar3 = "3. Toda madre o responsable del neonato recibe orientación sobre acciones preventivas según normas.";
            const neonEstandar4 = "4. Toda madre o responsable del neonato recibe tratamiento prescrito y orientación farmacoterapéutica.";
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 1 AND 6`).run(neonEstandar1, neonCeRowForEstandar1.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 7 AND 15`).run(neonEstandar2, neonCeRowForEstandar1.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 16 AND 24`).run(neonEstandar3, neonCeRowForEstandar1.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 25 AND 30`).run(neonEstandar4, neonCeRowForEstandar1.id);
        }
    }
    // Migración: LACT_5 — pre (1–2), consulta (3–4), post-consulta (5 y 6)
    const lact5RowForEstandar = exports.db.prepare("SELECT id FROM standards WHERE code = 'LACT_5'").get();
    if (lact5RowForEstandar) {
        const critColsLact = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
        if (critColsLact.some((c) => c.name === "estandar")) {
            const lactStd1 = "1. Toda niña/o recibe evaluación inicial, según normas.";
            const lactStd2 = "2. A toda niña/o se le realiza monitoreo de crecimiento, según normas.";
            const lactStd3 = "3. Toda niña/o de 29 días a menores de 5 años recibe atención integral, según normas.";
            const lactStd4 = "4. Toda madre o responsable de la niña/o recibe orientación sobre acciones preventivas según normas.";
            const lactStd5 = "5. Toda madre o responsable de la niña/o recibe tratamiento prescrito y orientación farmacoterapéutica.";
            const lactStd6 = "6. A toda niña/o se le administra biológico según esquema de vacunación.";
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 1 AND 5`).run(lactStd1, lact5RowForEstandar.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 6 AND 16`).run(lactStd2, lact5RowForEstandar.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 17 AND 27`).run(lactStd3, lact5RowForEstandar.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 28 AND 38`).run(lactStd4, lact5RowForEstandar.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 39 AND 45`).run(lactStd5, lact5RowForEstandar.id);
            exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE standard_id = ? AND sort_order BETWEEN 46 AND 48`).run(lactStd6, lact5RowForEstandar.id);
        }
    }
    // Migración: sincronizar criterios con Excel ESTANDARES -estrategia atencion integral (omite hoja TABULACION)
    // Para forzar re-sincronización: node reset-excel-sync.js y reiniciar servidor
    const excelJsonPath = node_path_1.default.join(__dirname, "..", "src", "standards_from_excel.json");
    exports.db.exec("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY)");
    const dengueXlsxSyncDone = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'dengue_standards_xlsx_v1'").get();
    if (!dengueXlsxSyncDone) {
        const loadedDengue = loadDengueCriteriaFromStandardsJson();
        const dengueStdRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'DENGUE'").get();
        if (loadedDengue?.length && dengueStdRow) {
            const nowDengue = new Date().toISOString();
            exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(dengueStdRow.id);
            exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(dengueStdRow.id);
            const critColsDengueSync = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            const hasEstSync = critColsDengueSync.some((c) => c.name === "estandar");
            const hasSecSync = critColsDengueSync.some((c) => c.name === "section_header");
            if (hasEstSync && hasSecSync) {
                const st = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, estandar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                for (const c of loadedDengue) {
                    st.run((0, node_crypto_1.randomUUID)(), dengueStdRow.id, c.name, `DENGUE_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section ?? null, c.estandar ?? null, nowDengue);
                }
            }
            else if (hasSecSync) {
                const st = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
                for (const c of loadedDengue) {
                    st.run((0, node_crypto_1.randomUUID)(), dengueStdRow.id, c.name, `DENGUE_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section ?? null, nowDengue);
                }
            }
            else {
                const st = exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
                for (const c of loadedDengue) {
                    st.run((0, node_crypto_1.randomUUID)(), dengueStdRow.id, c.name, `DENGUE_C${c.sort_order}`, null, c.medio || null, c.sort_order, nowDengue);
                }
            }
            exports.db.prepare("INSERT INTO _migrations (id) VALUES ('dengue_standards_xlsx_v1')").run();
        }
    }
    const alreadySync = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'excel_standards_sync'").get();
    if (!alreadySync && node_fs_1.default.existsSync(excelJsonPath)) {
        try {
            const data = JSON.parse(node_fs_1.default.readFileSync(excelJsonPath, "utf-8"));
            const now = new Date().toISOString();
            const delFindings = exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)");
            const delCriteria = exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?");
            const critCols = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            const hasEstandar = critCols.some((col) => col.name === "estandar");
            const insCriteria = hasEstandar
                ? exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, estandar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                : exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
            for (const [code, item] of Object.entries(data)) {
                const row = exports.db.prepare("SELECT id FROM standards WHERE code = ?").get(code);
                if (row && item.criteria?.length) {
                    delFindings.run(row.id);
                    delCriteria.run(row.id);
                    const sheetOrder = typeof item.sheet_order === "number" ? item.sheet_order : 999;
                    exports.db.prepare("UPDATE standards SET sort_order = ? WHERE id = ?").run(sheetOrder, row.id);
                    for (const c of item.criteria) {
                        if (hasEstandar) {
                            insCriteria.run((0, node_crypto_1.randomUUID)(), row.id, c.name, `${code}_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section || null, c.estandar || null, now);
                        }
                        else {
                            insCriteria.run((0, node_crypto_1.randomUUID)(), row.id, c.name, `${code}_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section || null, now);
                        }
                    }
                }
            }
            exports.db.prepare("INSERT INTO _migrations (id) VALUES ('excel_standards_sync')").run();
        }
        catch (e) {
            console.warn("No se pudo sincronizar criterios desde standards_from_excel.json:", e);
        }
    }
    // EXTRAMUROS: sincronizar desde JSON si falta migración, falta detalle-por-estándar, o el conteo difiere
    if (node_fs_1.default.existsSync(excelJsonPath)) {
        try {
            const dataExtr = JSON.parse(node_fs_1.default.readFileSync(excelJsonPath, "utf-8"));
            const exItem = dataExtr.EXTRAMUROS;
            const exRow = exports.db.prepare("SELECT id FROM standards WHERE code = 'EXTRAMUROS'").get();
            if (exItem?.criteria?.length && exRow) {
                const dbCount = exports.db.prepare("SELECT COUNT(*) as c FROM standard_criteria WHERE standard_id = ?").get(exRow.id).c;
                const extramurosNormaApplied = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'extramuros_norma_marzo_2026'").get();
                const extramurosDetalleEstandar = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'extramuros_detalle_en_estandar_v1'").get();
                const needsExtramurosSync = !extramurosNormaApplied || !extramurosDetalleEstandar || dbCount !== exItem.criteria.length;
                if (needsExtramurosSync) {
                    const nowEx = new Date().toISOString();
                    exports.db.prepare("DELETE FROM standard_findings WHERE criterion_id IN (SELECT id FROM standard_criteria WHERE standard_id = ?)").run(exRow.id);
                    exports.db.prepare("DELETE FROM standard_criteria WHERE standard_id = ?").run(exRow.id);
                    const critColsEx = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
                    const hasEstandarEx = critColsEx.some((col) => col.name === "estandar");
                    const insEx = hasEstandarEx
                        ? exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, estandar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                        : exports.db.prepare("INSERT INTO standard_criteria (id, standard_id, name, code, description, medio_verificacion, sort_order, section_header, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
                    for (const c of exItem.criteria) {
                        if (hasEstandarEx) {
                            insEx.run((0, node_crypto_1.randomUUID)(), exRow.id, c.name, `EXTRAMUROS_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section || null, c.estandar || null, nowEx);
                        }
                        else {
                            insEx.run((0, node_crypto_1.randomUUID)(), exRow.id, c.name, `EXTRAMUROS_C${c.sort_order}`, null, c.medio || null, c.sort_order, c.section || null, nowEx);
                        }
                    }
                    if (!extramurosNormaApplied) {
                        exports.db.prepare("INSERT INTO _migrations (id) VALUES ('extramuros_norma_marzo_2026')").run();
                    }
                    if (!extramurosDetalleEstandar) {
                        exports.db.prepare("INSERT INTO _migrations (id) VALUES ('extramuros_detalle_en_estandar_v1')").run();
                    }
                    console.log(`[db] EXTRAMUROS: ${exItem.criteria.length} criterios sincronizados desde standards_from_excel.json`);
                }
            }
        }
        catch (e) {
            console.warn("Sincronización EXTRAMUROS con JSON:", e);
        }
    }
    // EXTRAMUROS prenatal: el 3.er estándar oficial incluye 4 criterios (8, 17, 18, 19), no solo 2
    try {
        const p3Prenatal = "3. Toda embarazada con signos y síntomas de peligro es referida a un servicio de mayor capacidad resolutiva.";
        const extramurosP3Cuatro = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'extramuros_prenatal_estandar3_cuatro_v1'").get();
        if (!extramurosP3Cuatro) {
            const critColsP3 = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            if (critColsP3.some((c) => c.name === "estandar")) {
                exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE code IN ('EXTRAMUROS_C17', 'EXTRAMUROS_C18')").run(p3Prenatal);
            }
            exports.db.prepare("INSERT INTO _migrations (id) VALUES ('extramuros_prenatal_estandar3_cuatro_v1')").run();
        }
    }
    catch (e) {
        console.warn("Migración extramuros_prenatal_estandar3_cuatro_v1:", e);
    }
    // EXTRAMUROS prenatal: 2.º estándar = 10 criterios (incl. signos de peligro); 3.º = 4 (activa planes, boleta, visita)
    try {
        const p2Prenatal = "2. Toda embarazada con factores de riesgo recibe orientación sobre acciones preventivas del control prenatal durante la visita domiciliaria.";
        const p3PrenatalNorma = "3. Toda embarazada con signos y síntomas de peligro es referida a un servicio de mayor capacidad resolutiva.";
        const extramurosPrenatal23 = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'extramuros_prenatal_estandar2_3_norma_v1'").get();
        if (!extramurosPrenatal23) {
            const critCols23 = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            if (critCols23.some((c) => c.name === "estandar")) {
                exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE code = 'EXTRAMUROS_C8'").run(p2Prenatal);
                exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE code = 'EXTRAMUROS_C20'").run(p3PrenatalNorma);
            }
            exports.db.prepare("INSERT INTO _migrations (id) VALUES ('extramuros_prenatal_estandar2_3_norma_v1')").run();
        }
    }
    catch (e) {
        console.warn("Migración extramuros_prenatal_estandar2_3_norma_v1:", e);
    }
    // EXTRAMUROS puérpero: 1.er estándar 7 criterios; 2.º 10 criterios (orientación); medios según norma
    try {
        const u1Puerp = "1. A toda puérpera se le realiza visita domiciliaria de control y seguimiento.";
        const u2Puerp = "2. Toda puérpera recibe orientación sobre acciones preventivas durante la visita domiciliaria.";
        const medioOrientPuerp = "Observación, Ficha Clínica y Entrevista a usuaria.";
        const extramurosPuerp = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'extramuros_puerperio_norma_v1'").get();
        if (!extramurosPuerp) {
            const colsP = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            if (colsP.some((c) => c.name === "estandar")) {
                exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE code IN ('EXTRAMUROS_C24', 'EXTRAMUROS_C25', 'EXTRAMUROS_C26', 'EXTRAMUROS_C27')").run(u1Puerp);
                exports.db.prepare("UPDATE standard_criteria SET estandar = ? WHERE code = 'EXTRAMUROS_C28'").run(u2Puerp);
            }
            exports.db.prepare("UPDATE standard_criteria SET medio_verificacion = ? WHERE code = 'EXTRAMUROS_C23'").run("Ficha Clínica y Observación");
            const c28a37 = Array.from({ length: 10 }, (_, k) => `EXTRAMUROS_C${28 + k}`);
            const ph = c28a37.map(() => "?").join(", ");
            exports.db.prepare(`UPDATE standard_criteria SET medio_verificacion = ? WHERE code IN (${ph})`).run(medioOrientPuerp, ...c28a37);
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C37' AND name LIKE '%resposable%'").run("Maternidad y paternidad responsable.");
            exports.db.prepare("INSERT INTO _migrations (id) VALUES ('extramuros_puerperio_norma_v1')").run();
        }
    }
    catch (e) {
        console.warn("Migración extramuros_puerperio_norma_v1:", e);
    }
    // EXTRAMUROS neonato: 1.er estándar 7 criterios; 2.º 9 criterios; medios según norma
    try {
        const n1Neo = "1. A todo neonato se le realiza visita domiciliaria de control y seguimiento.";
        const n2Neo = "2. Toda madre o responsable del neonato recibe orientación sobre acciones preventivas durante la visita domiciliaria.";
        const medioNeoOrient = "Observación, Ficha Clínica, Registro de visita domiciliaria.";
        const extramurosNeo = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'extramuros_neonato_norma_v1'").get();
        if (!extramurosNeo) {
            const colsN = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            if (colsN.some((c) => c.name === "estandar")) {
                const c38a44 = ["EXTRAMUROS_C38", "EXTRAMUROS_C39", "EXTRAMUROS_C40", "EXTRAMUROS_C41", "EXTRAMUROS_C42", "EXTRAMUROS_C43", "EXTRAMUROS_C44"];
                const ph1 = c38a44.map(() => "?").join(", ");
                exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE code IN (${ph1})`).run(n1Neo, ...c38a44);
                const c45a53 = Array.from({ length: 9 }, (_, k) => `EXTRAMUROS_C${45 + k}`);
                const ph2 = c45a53.map(() => "?").join(", ");
                exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE code IN (${ph2})`).run(n2Neo, ...c45a53);
            }
            exports.db.prepare("UPDATE standard_criteria SET medio_verificacion = ? WHERE code IN ('EXTRAMUROS_C40', 'EXTRAMUROS_C41', 'EXTRAMUROS_C44')").run("Observación y Ficha Clínica");
            const c45a53m = Array.from({ length: 9 }, (_, k) => `EXTRAMUROS_C${45 + k}`);
            const phm = c45a53m.map(() => "?").join(", ");
            exports.db.prepare(`UPDATE standard_criteria SET medio_verificacion = ? WHERE code IN (${phm})`).run(medioNeoOrient, ...c45a53m);
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C39'").run("Seguimiento al 3o. y 7o. día. Verifica: Infección local, diarrea, candidiasis oral, cualquier problema de alimentación (2o. día), Bajo Peso al nacer (3o.) Problema de crecimiento (30 días)");
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C44'").run("Evalúa perímetro braquial en menores de 8 días.");
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C49'").run("Medidas preventivas de higiene incluyendo lavado de manos y cuidados del cordón umbilical.");
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C53'").run("Cuidados post-vacunación BCG.");
            exports.db.prepare("INSERT INTO _migrations (id) VALUES ('extramuros_neonato_norma_v1')").run();
        }
    }
    catch (e) {
        console.warn("Migración extramuros_neonato_norma_v1:", e);
    }
    // EXTRAMUROS niños 29 días a <5 años: i1=2, i2=8, i3=13 criterios (norma extramuros)
    try {
        const i1Ninos = "1. El proveedor de salud registra toda niña/o a nivel comunitario.";
        const i2Ninos = "2. A toda niña/o con factores de riesgo se le realiza visita domiciliaria de control y seguimiento.";
        const i3Ninos = "3. Toda madre o responsable de la niña/o recibe orientación sobre acciones de prevención durante la visita domiciliaria.";
        const medioNinosOrient = "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria";
        const medioNinosLm = "Observación, Ficha Clínica y entrevista a usuaria/o";
        const extramurosNinos = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'extramuros_ninos_29_norma_v1'").get();
        if (!extramurosNinos) {
            const colsNi = exports.db.prepare("PRAGMA table_info(standard_criteria)").all();
            if (colsNi.some((c) => c.name === "estandar")) {
                const c54a55 = ["EXTRAMUROS_C54", "EXTRAMUROS_C55"];
                const ph54 = c54a55.map(() => "?").join(", ");
                exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE code IN (${ph54})`).run(i1Ninos, ...c54a55);
                const c56a63 = Array.from({ length: 8 }, (_, k) => `EXTRAMUROS_C${56 + k}`);
                const ph56 = c56a63.map(() => "?").join(", ");
                exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE code IN (${ph56})`).run(i2Ninos, ...c56a63);
                const c64a76 = Array.from({ length: 13 }, (_, k) => `EXTRAMUROS_C${64 + k}`);
                const ph64 = c64a76.map(() => "?").join(", ");
                exports.db.prepare(`UPDATE standard_criteria SET estandar = ? WHERE code IN (${ph64})`).run(i3Ninos, ...c64a76);
            }
            exports.db.prepare("UPDATE standard_criteria SET medio_verificacion = ? WHERE code IN ('EXTRAMUROS_C59', 'EXTRAMUROS_C60', 'EXTRAMUROS_C61')").run(medioNinosLm);
            const c64a76m = Array.from({ length: 13 }, (_, k) => `EXTRAMUROS_C${64 + k}`);
            const ph64m = c64a76m.map(() => "?").join(", ");
            exports.db.prepare(`UPDATE standard_criteria SET medio_verificacion = ? WHERE code IN (${ph64m})`).run(medioNinosOrient, ...c64a76m);
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C58'").run("Evalúa circunferencia media del brazo para evaluación de riesgo nutricional y refiere oportunamente.");
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C60'").run("Verifica lactancia materna continuada hasta los dos años y alimentación complementaria.");
            exports.db.prepare("UPDATE standard_criteria SET name = ? WHERE code = 'EXTRAMUROS_C64'").run("Signos y síntomas de peligro. (Según edad)");
            exports.db.prepare("INSERT INTO _migrations (id) VALUES ('extramuros_ninos_29_norma_v1')").run();
        }
    }
    catch (e) {
        console.warn("Migración extramuros_ninos_29_norma_v1:", e);
    }
    // Migración: sustituir care_levels por establecimientos DDRISS Guatemala, Área Central (mediciones y encuestas)
    try {
        exports.db.exec("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY)");
        const ddrisDone = exports.db.prepare("SELECT 1 FROM _migrations WHERE id = 'ddris_area_central_care_levels_v1'").get();
        if (!ddrisDone) {
            exports.db.pragma("foreign_keys = OFF");
            try {
                exports.db.prepare("UPDATE standard_findings SET care_level_id = NULL WHERE care_level_id IS NOT NULL").run();
                if (exports.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='survey_instances'").get()) {
                    const sic = exports.db.prepare("PRAGMA table_info(survey_instances)").all();
                    if (sic.some((c) => c.name === "care_level_id")) {
                        exports.db.prepare("UPDATE survey_instances SET care_level_id = NULL WHERE care_level_id IS NOT NULL").run();
                    }
                }
                if (exports.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='goals'").get()) {
                    exports.db.prepare("UPDATE goals SET care_level_id = NULL WHERE care_level_id IS NOT NULL").run();
                }
                if (exports.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='indicator_readings'").get()) {
                    exports.db.prepare("UPDATE indicator_readings SET care_level_id = NULL WHERE care_level_id IS NOT NULL").run();
                }
                if (exports.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='indicators'").get()) {
                    exports.db.prepare("UPDATE indicators SET care_level_id = NULL WHERE care_level_id IS NOT NULL").run();
                }
                if (exports.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='scheduled_audits'").get()) {
                    exports.db.prepare("UPDATE scheduled_audits SET care_level_id = NULL WHERE care_level_id IS NOT NULL").run();
                }
                exports.db.prepare("DELETE FROM care_levels").run();
                seedDdriAreaCentralCareLevels();
                exports.db.prepare("INSERT OR IGNORE INTO _migrations (id) VALUES ('ddris_area_central_care_levels_v1')").run();
                console.log("[db] care_levels: 23 establecimientos DDRISS (Área Central, Guatemala)");
            }
            finally {
                exports.db.pragma("foreign_keys = ON");
            }
        }
    }
    catch (e) {
        console.warn("Migración ddris_area_central_care_levels_v1:", e);
        try {
            exports.db.pragma("foreign_keys = ON");
        }
        catch {
            /* */
        }
    }
    // Seed care_levels solo si la tabla quedó vacía (p. ej. base nueva)
    const careCount = exports.db.prepare("SELECT COUNT(*) as c FROM care_levels").get();
    if (careCount.c === 0) {
        seedDdriAreaCentralCareLevels();
    }
}

import { getToken, clearToken } from "./auth";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export type ApiError = { error: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) clearToken();

  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;

  if (!res.ok) {
    const msg =
      data && typeof data === "object" && "error" in (data as any) ? String((data as any).error) : "Error";
    throw new Error(msg);
  }

  return data as T;
}

export type LoginResponse = {
  token: string;
  user: { id: string; username: string; role: "admin" | "calidad" | "lectura" };
};

export function login(username: string, password: string) {
  return request<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export type RegisterPayload = {
  ministry_code: string;
  username: string;
  password: string;
  role?: "admin" | "calidad" | "lectura";
};

export function register(data: RegisterPayload) {
  return request<LoginResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      ministry_code: data.ministry_code,
      username: data.username,
      password: data.password,
      role: data.role ?? "lectura",
    }),
  });
}

export type CareLevel = { id: string; name: string; code: string; created_at: string };

export const INDICATOR_CATEGORIES = [
  "infecciones_respiratorias",
  "dengue",
  "inmunizacion",
  "satisfaccion",
  "otro",
] as const;
export type IndicatorCategory = (typeof INDICATOR_CATEGORIES)[number];

export type Indicator = {
  id: string;
  name: string;
  description: string | null;
  unit: string | null;
  target: number | null;
  active: boolean;
  category: IndicatorCategory | null;
  care_level_id: string | null;
  created_at: string;
};

export type IndicatorReading = {
  id: string;
  indicator_id: string;
  care_level_id: string | null;
  value: number;
  period_date: string;
  created_at: string;
};

export type Goal = {
  id: string;
  indicator_id: string;
  care_level_id: string | null;
  target_value: number;
  alert_below: number | null;
  alert_above: number | null;
  year: number;
  created_at: string;
};

export type ScheduledAudit = {
  id: string;
  title: string;
  care_level_id: string | null;
  scheduled_at: string;
  status: "programada" | "realizada" | "cancelada";
  type: "auditoria" | "supervision" | "visita" | "medicion" | "seguimiento";
  created_at: string;
};

export type AuditTodayItem = {
  id: string;
  title: string;
  care_level_id: string | null;
  scheduled_at: string;
  status: string;
  type: "auditoria" | "supervision" | "visita" | "medicion" | "seguimiento";
};

export type DashboardSummary = {
  indicators_active: number;
  standards_count: number;
  surveys_count: number;
  audits_scheduled: number;
  audits_today?: AuditTodayItem[];
  alerts: { indicator_id: string; goal_id: string; message: string }[];
  alerts_count: number;
};

export function listCareLevels() {
  return request<{ items: CareLevel[] }>("/care-levels");
}

export function listIndicators(params?: { category?: string; care_level_id?: string }) {
  const q = new URLSearchParams();
  if (params?.category) q.set("category", params.category);
  if (params?.care_level_id) q.set("care_level_id", params.care_level_id);
  const query = q.toString();
  return request<{ items: Indicator[] }>(`/indicators${query ? `?${query}` : ""}`);
}
export function createIndicator(input: Partial<Indicator> & { name: string }) {
  return request<{ id: string }>("/indicators", { method: "POST", body: JSON.stringify(input) });
}
export function updateIndicator(id: string, input: Partial<Indicator>) {
  return request<{ ok: true }>(`/indicators/${id}`, { method: "PUT", body: JSON.stringify(input) });
}
export function deleteIndicator(id: string) {
  return request<{ ok: true }>(`/indicators/${id}`, { method: "DELETE" });
}

export function listIndicatorReadings(indicatorId: string, limit?: number) {
  const q = limit != null ? `?limit=${limit}` : "";
  return request<{ items: IndicatorReading[] }>(`/indicators/${indicatorId}/readings${q}`);
}
export function createReading(data: {
  indicator_id: string;
  care_level_id?: string | null;
  value: number;
  period_date: string;
}) {
  return request<{ id: string }>("/readings", { method: "POST", body: JSON.stringify(data) });
}

export function listGoals(params?: { indicator_id?: string; year?: number }) {
  const q = new URLSearchParams();
  if (params?.indicator_id) q.set("indicator_id", params.indicator_id);
  if (params?.year != null) q.set("year", String(params.year));
  const query = q.toString();
  return request<{ items: Goal[] }>(`/goals${query ? `?${query}` : ""}`);
}
export function createGoal(data: Partial<Goal> & { indicator_id: string; target_value: number; year: number }) {
  return request<{ id: string }>("/goals", { method: "POST", body: JSON.stringify(data) });
}
export function updateGoal(id: string, data: Partial<Goal>) {
  return request<{ ok: true }>(`/goals/${id}`, { method: "PUT", body: JSON.stringify(data) });
}
export function deleteGoal(id: string) {
  return request<{ ok: true }>(`/goals/${id}`, { method: "DELETE" });
}

export function listScheduledAudits(params?: { from?: string; to?: string }) {
  const q = new URLSearchParams();
  if (params?.from) q.set("from", params.from);
  if (params?.to) q.set("to", params.to);
  const query = q.toString();
  return request<{ items: ScheduledAudit[] }>(`/scheduled-audits${query ? `?${query}` : ""}`);
}
export function createScheduledAudit(data: Partial<ScheduledAudit> & { title: string; scheduled_at: string }) {
  return request<{ id: string }>("/scheduled-audits", { method: "POST", body: JSON.stringify(data) });
}
export function updateScheduledAudit(id: string, data: Partial<ScheduledAudit>) {
  return request<{ ok: true }>(`/scheduled-audits/${id}`, { method: "PUT", body: JSON.stringify(data) });
}
export function deleteScheduledAudit(id: string) {
  return request<{ ok: true }>(`/scheduled-audits/${id}`, { method: "DELETE" });
}

export function getDashboardSummary() {
  return request<DashboardSummary>("/dashboard/summary");
}

export type Notification = {
  id: string;
  title: string;
  message: string | null;
  type: "info" | "success" | "warning";
  link: string | null;
  read: boolean;
  created_at: string;
};

export function listNotifications(params?: { unread_only?: boolean; limit?: number }) {
  const q = new URLSearchParams();
  if (params?.unread_only) q.set("unread_only", "1");
  if (params?.limit != null) q.set("limit", String(params.limit));
  const query = q.toString();
  return request<{ items: Notification[] }>(`/notifications${query ? `?${query}` : ""}`);
}

export function markNotificationRead(id: string) {
  return request<{ ok: true }>(`/notifications/${id}/read`, { method: "PATCH" });
}

export function markAllNotificationsRead() {
  return request<{ ok: true }>("/notifications/read-all", { method: "POST" });
}

export type Standard = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  created_at: string;
};

export type StandardCriterion = {
  id: string;
  standard_id: string;
  name: string;
  code: string;
  description: string | null;
  medio_verificacion: string | null;
  sort_order: number;
  created_at: string;
};

export type Survey = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  created_at: string;
};

export type SurveyResult = {
  id: string;
  survey_id: string;
  period_date: string;
  value: number;
  respondents_count: number | null;
  created_at: string;
};

export function listStandards() {
  return request<{ items: Standard[] }>("/standards");
}
export function createStandard(data: Partial<Standard> & { name: string; code: string }) {
  return request<{ id: string }>("/standards", { method: "POST", body: JSON.stringify(data) });
}
export function updateStandard(id: string, data: Partial<Standard>) {
  return request<{ ok: true }>(`/standards/${id}`, { method: "PUT", body: JSON.stringify(data) });
}
export function deleteStandard(id: string) {
  return request<{ ok: true }>(`/standards/${id}`, { method: "DELETE" });
}

export function listStandardCriteria(standardId: string) {
  return request<{ items: StandardCriterion[] }>(`/standards/${standardId}/criteria`);
}
export function createStandardCriterion(standardId: string, data: Partial<StandardCriterion> & { name: string; code: string }) {
  return request<{ id: string }>(`/standards/${standardId}/criteria`, { method: "POST", body: JSON.stringify({ ...data, standard_id: standardId }) });
}
export function updateStandardCriterion(standardId: string, id: string, data: Partial<StandardCriterion>) {
  return request<{ ok: true }>(`/standards/${standardId}/criteria/${id}`, { method: "PUT", body: JSON.stringify(data) });
}
export function deleteStandardCriterion(standardId: string, id: string) {
  return request<{ ok: true }>(`/standards/${standardId}/criteria/${id}`, { method: "DELETE" });
}

export type StandardFinding = {
  id: string;
  criterion_id: string;
  cumple: 0 | 1;
  observation: string | null;
  criterion_name?: string;
  criterion_code?: string;
};

export type ComplianceHistoryItem = {
  evaluation_date: string;
  total: number;
  cumple: number;
  compliance_pct: number;
};

export function saveStandardFinding(data: {
  criterion_id: string;
  evaluation_date: string;
  care_level_id?: string | null;
  /** Quién realiza la medición (misma fecha/centro sin mezclar filas) */
  evaluator_label?: string | null;
  /** Espacio medición/seguimiento (omitir o "default" para el principal). */
  session_key?: string | null;
  cumple?: 0 | 1;
  cumple_1?: 0 | 1 | 2 | null;
  cumple_2?: 0 | 1 | 2 | null;
  cumple_3?: 0 | 1 | 2 | null;
  observacion_1?: 0 | 1 | 2 | null;
  observacion_2?: 0 | 1 | 2 | null;
  observacion_3?: 0 | 1 | 2 | null;
  observation?: string | null;
}) {
  return request<{ id: string; updated?: boolean }>("/standard-findings", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export type EvaluationSessionItem = {
  session_key: string;
  title: string;
  kind: "medicion" | "seguimiento";
  sort_index: number;
};

export function listEvaluationSessions(
  evaluationDate: string,
  careLevelId?: string | null,
  evaluatorLabel?: string | null
) {
  const params = new URLSearchParams({ evaluation_date: evaluationDate });
  if (careLevelId) params.set("care_level_id", careLevelId);
  if (evaluatorLabel != null && evaluatorLabel !== "") params.set("evaluator_label", evaluatorLabel);
  return request<{ items: EvaluationSessionItem[] }>(`/evaluation-sessions?${params}`);
}

export function createEvaluationSession(data: {
  evaluation_date: string;
  care_level_id?: string | null;
  evaluator_label?: string | null;
  title: string;
  kind: "medicion" | "seguimiento";
}) {
  return request<{ session_key: string; title: string; kind: "medicion" | "seguimiento" }>("/evaluation-sessions", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getStandardComplianceHistory(standardId: string, limit?: number) {
  const q = limit != null ? `?limit=${limit}` : "";
  return request<{ items: ComplianceHistoryItem[] }>(`/standards/${standardId}/compliance-history${q}`);
}

export function getStandardFindings(
  standardId: string,
  evaluationDate: string,
  careLevelId?: string | null,
  evaluatorLabel?: string | null
) {
  const params = new URLSearchParams({ evaluation_date: evaluationDate });
  if (careLevelId) params.set("care_level_id", careLevelId);
  if (evaluatorLabel != null && evaluatorLabel !== "") params.set("evaluator_label", evaluatorLabel);
  return request<{ items: StandardFinding[] }>(`/standards/${standardId}/findings?${params}`);
}

export type StandardMeasurement = {
  evaluation_date: string;
  care_level_id: string | null;
  care_level_name: string;
  evaluator_label?: string;
};

export function getStandardMeasurements(
  standardId: string,
  limit?: number,
  evaluatorLabel?: string | null
) {
  const q = new URLSearchParams();
  if (limit != null) q.set("limit", String(limit));
  if (evaluatorLabel != null && evaluatorLabel !== "") q.set("evaluator_label", evaluatorLabel);
  const qs = q.toString();
  return request<{ items: StandardMeasurement[] }>(`/standards/${standardId}/measurements${qs ? `?${qs}` : ""}`);
}

export type Visit = {
  evaluation_date: string;
  care_level_id: string | null;
  care_level_name: string;
  /** Nombre o etiqueta de quien hizo la medición */
  evaluator_label?: string;
};

export function listVisits(limit?: number) {
  const q = limit != null ? `?limit=${limit}` : "";
  return request<{ items: Visit[] }>(`/visits${q}`);
}

export type VisitSummary = Visit & {
  session_key?: string;
  total: number;
  cumple: number;
  compliance_pct: number;
};

export function getVisitsSummary(params?: {
  care_level_id?: string | null;
  evaluator_label?: string | null;
  session_key?: string | null;
  limit?: number;
}) {
  const q = new URLSearchParams();
  if (params?.care_level_id) q.set("care_level_id", params.care_level_id);
  if (params?.evaluator_label != null && params.evaluator_label !== "") {
    q.set("evaluator_label", params.evaluator_label);
  }
  if (params?.session_key != null && params.session_key !== "") {
    q.set("session_key", params.session_key);
  }
  if (params?.limit != null) q.set("limit", String(params.limit));
  const query = q.toString();
  return request<{ items: VisitSummary[] }>(`/visits-summary${query ? `?${query}` : ""}`);
}

export type VisitCriterion = {
  id: string;
  name: string;
  code: string;
  standard_id: string;
  medio_verificacion: string | null;
  section_header?: string | null;
  estandar?: string | null;
  /** Orden oficial del instrumento; ausente en bases antiguas. */
  sort_order?: number;
  finding: {
    cumple: 0 | 1;
    cumple_1?: 0 | 1 | 2 | null;
    cumple_2?: 0 | 1 | 2 | null;
    cumple_3?: 0 | 1 | 2 | null;
    observacion_1?: 0 | 1 | 2 | null;
    observacion_2?: 0 | 1 | 2 | null;
    observacion_3?: 0 | 1 | 2 | null;
    observation: string | null;
  } | null;
};

export type VisitStandard = {
  id: string;
  name: string;
  code: string;
  criteria: VisitCriterion[];
};

export function getVisitData(
  evaluationDate: string,
  careLevelId?: string | null,
  evaluatorLabel?: string | null,
  sessionKey?: string | null
) {
  const params = new URLSearchParams({ evaluation_date: evaluationDate });
  if (careLevelId) params.set("care_level_id", careLevelId);
  if (evaluatorLabel != null && evaluatorLabel !== "") params.set("evaluator_label", evaluatorLabel);
  if (sessionKey != null && sessionKey !== "" && sessionKey !== "default") {
    params.set("session_key", sessionKey);
  }
  return request<{ items: VisitStandard[]; total_criteria: number }>(`/visit-data?${params}`);
}

export function deleteVisit(evaluationDate: string, careLevelId?: string | null, evaluatorLabel?: string | null) {
  const params = new URLSearchParams({ evaluation_date: evaluationDate });
  if (careLevelId) params.set("care_level_id", careLevelId);
  if (evaluatorLabel != null && evaluatorLabel !== "") params.set("evaluator_label", evaluatorLabel);
  return request<{ deleted: number }>(`/visit?${params}`, { method: "DELETE" });
}

export function listSurveys() {
  return request<{ items: Survey[] }>("/surveys");
}
export function createSurvey(data: Partial<Survey> & { name: string; code: string }) {
  return request<{ id: string }>("/surveys", { method: "POST", body: JSON.stringify(data) });
}
export function updateSurvey(id: string, data: Partial<Survey>) {
  return request<{ ok: true }>(`/surveys/${id}`, { method: "PUT", body: JSON.stringify(data) });
}
export function deleteSurvey(id: string) {
  return request<{ ok: true }>(`/surveys/${id}`, { method: "DELETE" });
}

export function listSurveyResults(surveyId: string, limit?: number) {
  const q = limit != null ? `?limit=${limit}` : "";
  return request<{ items: SurveyResult[] }>(`/surveys/${surveyId}/results${q}`);
}
export function createSurveyResult(data: { survey_id: string; period_date: string; value: number; respondents_count?: number | null }) {
  return request<{ id: string }>("/survey-results", { method: "POST", body: JSON.stringify(data) });
}

export type SurveyResultBulkItem = {
  period_date: string;
  value: number;
  respondents_count?: number | null;
};

export function createSurveyResultsBulk(surveyId: string, items: SurveyResultBulkItem[]) {
  return request<{ inserted: number; ids: string[] }>("/survey-results/bulk", {
    method: "POST",
    body: JSON.stringify({ survey_id: surveyId, items }),
  });
}

// Encuestas tipo Excel (satisfacción)
export type SurveyForm = { id: string; name: string; code: string };
export type SurveyFormQuestion = {
  id: string;
  number: string;
  text: string;
  type: string;
  sort_order: number;
  options: { id: string; text: string; weight: number }[];
};
export type SurveyInstance = {
  id: string;
  form_id: string;
  /** Código del formulario (ej. SATISFACCION, SATISFACCION_MATERNIDAD). */
  form_code?: string;
  evaluation_date: string;
  care_level_id: string | null;
  care_level_name: string;
  evaluator_label?: string;
  // Número de encuestados estimado (max respondent_index encontrado en respuestas)
  respondentCount?: number;
};
export type SurveyInstanceRow = {
  question_id: string;
  question_number: string;
  question_text: string;
  option_id: string;
  option_text: string;
  weight: number;
  respondents: number[];
};

export function listSurveyForms() {
  return request<{ items: SurveyForm[] }>("/survey-forms");
}
export function getSurveyForm(id: string) {
  return request<SurveyForm & { questions: SurveyFormQuestion[] }>(`/survey-forms/${id}`);
}
export function listSurveyInstances(params?: { form_id?: string; from?: string; to?: string }) {
  const q = new URLSearchParams();
  if (params?.form_id) q.set("form_id", params.form_id);
  if (params?.from) q.set("from", params.from);
  if (params?.to) q.set("to", params.to);
  const query = q.toString();
  return request<{ items: SurveyInstance[] }>(`/survey-instances${query ? `?${query}` : ""}`);
}
export function createSurveyInstance(data: {
  form_id: string;
  evaluation_date: string;
  care_level_id?: string | null;
  evaluator_label?: string | null;
}) {
  return request<{ id: string }>("/survey-instances", { method: "POST", body: JSON.stringify(data) });
}
export function getSurveyInstance(id: string) {
  return request<
    SurveyInstance & {
      rows: SurveyInstanceRow[];
      respondentCount: number;
      responseObservations?: Record<string, string>;
      questions: SurveyFormQuestion[];
    }
  >(`/survey-instances/${id}`);
}
export function saveSurveyInstanceResponses(
  instanceId: string,
  data: {
    responses: { respondent_index: number; question_id: string; option_id: string }[];
    observations?: { respondent_index: number; question_id: string; text: string }[];
  }
) {
  return request<{ ok: boolean; count: number }>(`/survey-instances/${instanceId}/responses`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}
export function deleteSurveyInstance(id: string) {
  return request<{ ok: true }>(`/survey-instances/${id}`, { method: "DELETE" });
}
export function addSurveyObservationOption(questionId: string, text: string) {
  return request<{ id: string }>("/survey-form-options", {
    method: "POST",
    body: JSON.stringify({ question_id: questionId, text }),
  });
}
export function removeSurveyObservationStaff(questionId: string, optionIds: string[]) {
  return request<{ ok: true }>("/survey-form-options/remove-staff", {
    method: "POST",
    body: JSON.stringify({ question_id: questionId, option_ids: optionIds }),
  });
}

export function health() {
  return request<{ ok: true }>("/health");
}


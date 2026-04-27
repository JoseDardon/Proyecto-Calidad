import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getDashboardSummary,
  listScheduledAudits,
  listSurveys,
  listSurveyResults,
  listSurveyInstances,
  listSurveyForms,
  getSurveyInstance,
  type DashboardSummary,
  type ScheduledAudit,
  type Survey,
  type SurveyResult,
  type SurveyInstance,
  type SurveyForm,
} from "../lib/api";
import { LoadingSpinner } from "../components/LoadingSpinner";
import { SurveyResultsCard, type SurveyInstanceData } from "../components/SurveyResultsDisplay";

const MANUAL_STORAGE_KEY = "reportes-manual-draft-v2";

type ReportManualDraft = {
  documentTitle: string;
  documentSubtitle: string;
  preparedByName: string;
  /** Asunto o referencia del informe */
  subject: string;
  /** Texto principal (manual) */
  narrative: string;
  /** Seguimiento, acuerdos o cierre (manual) */
  followUp: string;
  /** IDs de instancias de encuesta (satisfacción) a incluir con tabla y gráficas */
  embeddedSurveyInstanceIds: string[];
};

const defaultManualDraft = (): ReportManualDraft => ({
  documentTitle: "Ministerio de Salud · Calidad",
  documentSubtitle: "Tablero de comando digital · Estrategia Nacional de Salud Digital 2022-2032",
  preparedByName: "",
  subject: "",
  narrative: "",
  followUp: "",
  embeddedSurveyInstanceIds: [],
});

function loadManualDraft(): ReportManualDraft {
  try {
    let raw = localStorage.getItem(MANUAL_STORAGE_KEY);
    if (!raw) raw = localStorage.getItem("reportes-manual-draft-v1");
    if (!raw) return defaultManualDraft();
    const p = JSON.parse(raw) as Record<string, unknown>;
    const base = defaultManualDraft();
    const ids = p.embeddedSurveyInstanceIds;
    return {
      ...base,
      ...p,
      subject: (p.subject as string) ?? (p.introText as string) ?? "",
      narrative: (p.narrative as string) ?? (p.introText as string) ?? "",
      followUp: (p.followUp as string) ?? (p.closingText as string) ?? "",
      embeddedSurveyInstanceIds: Array.isArray(ids) ? (ids as string[]).slice(0, 5) : [],
    } as ReportManualDraft;
  } catch {
    return defaultManualDraft();
  }
}

function suggestedNarrative(summary: DashboardSummary, generatedAt: string): string {
  const d = new Date(generatedAt).toLocaleDateString("es", { dateStyle: "long" });
  return (
    `Informe con corte al ${d}. ` +
    `Indicadores activos: ${summary.indicators_active}; estándares en sistema: ${summary.standards_count}; ` +
    `encuestas registradas: ${summary.surveys_count}; auditorías programadas: ${summary.audits_scheduled}; ` +
    `alertas tempranas: ${summary.alerts_count}. ` +
    `(Complete este párrafo con el análisis de su equipo.)`
  );
}

function auditTypeLabel(t: ScheduledAudit["type"]): string {
  if (t === "visita") return "Visita";
  if (t === "medicion") return "Medición";
  if (t === "seguimiento") return "Seguimiento";
  if (t === "auditoria") return "Auditoría";
  if (t === "supervision") return "Supervisión";
  return String(t);
}

const MAX_EMBEDDED_SURVEYS = 5;

function surveyInstancePickerLabel(inst: SurveyInstance, formName: string): string {
  const n = inst.respondentCount ?? 0;
  return `${inst.evaluation_date} · ${formName} · ${inst.care_level_name}${
    inst.evaluator_label ? ` · ${inst.evaluator_label}` : ""
  } (${n} enc.)`;
}

function htmlForPrint(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("input").forEach((el) => {
    const inp = el as HTMLInputElement;
    const span = document.createElement("span");
    span.textContent = inp.value;
    span.className = inp.className;
    inp.replaceWith(span);
  });
  clone.querySelectorAll("textarea").forEach((el) => {
    const ta = el as HTMLTextAreaElement;
    const div = document.createElement("div");
    div.style.whiteSpace = "pre-wrap";
    div.textContent = ta.value;
    div.className = ta.className;
    ta.replaceWith(div);
  });
  return clone.innerHTML;
}

export function ReportesPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditRangeMonths, setAuditRangeMonths] = useState(3);
  const [manualDraft, setManualDraft] = useState<ReportManualDraft>(() => loadManualDraft());
  const [reportData, setReportData] = useState<{
    summary: DashboardSummary | null;
    surveys: Survey[];
    surveyResultsBySurvey: Record<string, SurveyResult[]>;
    audits: ScheduledAudit[];
    surveyInstancesInRange: SurveyInstance[];
    generatedAt: string;
  } | null>(null);
  const [surveyForms, setSurveyForms] = useState<SurveyForm[]>([]);
  const [embeddedSurveyData, setEmbeddedSurveyData] = useState<Record<string, SurveyInstanceData | null>>({});
  const [embeddedSurveyLoading, setEmbeddedSurveyLoading] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listSurveyForms()
      .then((r) => setSurveyForms(r.items))
      .catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem(MANUAL_STORAGE_KEY, JSON.stringify(manualDraft));
  }, [manualDraft]);

  const fetchReportPayload = useCallback(async (monthsBack: number) => {
    const from = new Date();
    from.setMonth(from.getMonth() - monthsBack);
    const toDay = new Date().toISOString().slice(0, 10);
    const fromDay = from.toISOString().slice(0, 10);
    const [summary, auditsRes, surveysRes, satisfactionInstancesRes] = await Promise.all([
      getDashboardSummary(),
      listScheduledAudits({
        from: fromDay,
        to: toDay,
      }),
      listSurveys(),
      listSurveyInstances({ from: fromDay, to: toDay }),
    ]);

    const surveyResultsBySurvey: Record<string, SurveyResult[]> = {};
    await Promise.all(
      surveysRes.items.map(async (sv) => {
        const rr = await listSurveyResults(sv.id, 24);
        surveyResultsBySurvey[sv.id] = rr.items;
      })
    );

    return {
      summary,
      surveys: surveysRes.items,
      surveyResultsBySurvey,
      audits: auditsRes.items,
      surveyInstancesInRange: satisfactionInstancesRes.items,
      generatedAt: new Date().toISOString(),
    };
  }, []);

  useEffect(() => {
    const ids = manualDraft.embeddedSurveyInstanceIds;
    if (ids.length === 0) {
      setEmbeddedSurveyData({});
      setEmbeddedSurveyLoading(false);
      return;
    }
    let cancelled = false;
    setEmbeddedSurveyLoading(true);
    setEmbeddedSurveyData({});
    Promise.all(
      ids.map((id) =>
        getSurveyInstance(id).catch(() => {
          return null;
        })
      )
    )
      .then((rows) => {
        if (cancelled) return;
        const next: Record<string, SurveyInstanceData | null> = {};
        ids.forEach((id, i) => {
          next[id] = rows[i];
        });
        setEmbeddedSurveyData(next);
      })
      .finally(() => {
        if (!cancelled) setEmbeddedSurveyLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [manualDraft.embeddedSurveyInstanceIds.join("|")]);

  const loadBoardData = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchReportPayload(auditRangeMonths);
      setReportData(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron traer los datos. Intente de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const refreshAutoOnly = async () => {
    if (!reportData) return;
    setLoading(true);
    setError(null);
    try {
      setReportData(await fetchReportPayload(auditRangeMonths));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron actualizar los datos.");
    } finally {
      setLoading(false);
    }
  };

  const applySuggestedNarrative = () => {
    if (!reportData?.summary) return;
    setManualDraft((d) => ({ ...d, narrative: suggestedNarrative(reportData.summary!, reportData.generatedAt) }));
  };

  const handlePrint = () => {
    if (!printRef.current) return;
    const win = window.open("", "_blank");
    if (!win) {
      alert("Permita ventanas emergentes para imprimir o guardar PDF.");
      return;
    }
    const bodyHtml = htmlForPrint(printRef.current);
    win.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Informe</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', system-ui, sans-serif; font-size: 10.5pt; color: #0f172a; margin: 0; padding: 0; }
  .print-bar { margin-bottom: 14px; padding: 10px 14px; background: #f1f5f9; border-radius: 8px; }
  .print-bar button { padding: 8px 16px; font-size: 13px; font-weight: 600; color: #fff; background: #0284c7; border: none; border-radius: 6px; cursor: pointer; }
  .sheet-print { max-width: 100%; }
  @media print {
    .print-bar { display: none !important; }
    .report-survey-embed { break-inside: avoid; page-break-inside: avoid; }
    .report-survey-embed svg { max-width: 100% !important; }
  }
</style></head><body>
<div class="print-bar"><button type="button" onclick="window.print()">Imprimir o guardar como PDF</button>
<span style="margin-left:10px;font-size:12px;color:#64748b">En la impresora elija &quot;Guardar como PDF&quot; si no va a imprimir en papel.</span></div>
<div class="sheet-print">${bodyHtml}</div>
</body></html>`);
    win.document.close();
    win.focus();
  };

  const formNameById = useMemo(() => new Map(surveyForms.map((f) => [f.id, f.name])), [surveyForms]);

  const toggleEmbeddedSurvey = (id: string, checked: boolean) => {
    setManualDraft((d) => {
      const next = new Set(d.embeddedSurveyInstanceIds);
      if (checked) {
        if (next.size >= MAX_EMBEDDED_SURVEYS) return d;
        next.add(id);
      } else {
        next.delete(id);
      }
      return { ...d, embeddedSurveyInstanceIds: [...next] };
    });
  };

  const periodLabel =
    auditRangeMonths === 1
      ? "último mes"
      : auditRangeMonths === 3
        ? "últimos 3 meses"
        : auditRangeMonths === 6
          ? "últimos 6 meses"
          : "último año";

  const autoLines = (() => {
    if (!reportData?.summary) return null;
    const s = reportData.summary;
    const lines: string[] = [];
    lines.push(
      `Resumen del tablero: ${s.indicators_active} indicadores activos · ${s.standards_count} estándares · ${s.surveys_count} encuestas · ${s.audits_scheduled} auditorías programadas · ${s.alerts_count} alertas tempranas.`
    );
    if (s.alerts_count > 0) {
      s.alerts.slice(0, 3).forEach((a) => lines.push(`• Alerta: ${a.message}`));
      if (s.alerts.length > 3) lines.push(`• …y ${s.alerts.length - 3} alerta(s) más en el tablero.`);
    }
    lines.push("");
    lines.push("Encuestas (última medición registrada por instrumento):");
    if (reportData.surveys.length === 0) {
      lines.push("— Sin encuestas configuradas.");
    } else {
      reportData.surveys.slice(0, 10).forEach((sv) => {
        const rows = [...(reportData.surveyResultsBySurvey[sv.id] ?? [])].sort((a, b) =>
          String(b.period_date).localeCompare(String(a.period_date))
        );
        const last = rows[0];
        if (last) {
          lines.push(`• ${sv.name}: ${last.period_date} → valor ${last.value}${last.respondents_count != null ? ` (${last.respondents_count} encuestados)` : ""}`);
        } else {
          lines.push(`• ${sv.name}: sin mediciones aún.`);
        }
      });
      if (reportData.surveys.length > 10) {
        lines.push(`… ${reportData.surveys.length - 10} encuesta(s) adicionales en el sistema.`);
      }
    }
    lines.push("");
    lines.push(`Calendario (${periodLabel}, ${reportData.audits.length} actividad(es)):`);
    if (reportData.audits.length === 0) {
      lines.push("— Sin actividades en el periodo seleccionado.");
    } else {
      reportData.audits.slice(0, 8).forEach((a) => {
        const dt = new Date(a.scheduled_at).toLocaleString("es", { dateStyle: "short", timeStyle: "short" });
        lines.push(`• ${dt} · ${auditTypeLabel(a.type)} · ${a.title} (${a.status})`);
      });
      if (reportData.audits.length > 8) {
        lines.push(`… y ${reportData.audits.length - 8} más en el calendario del tablero.`);
      }
    }
    return lines.join("\n");
  })();

  return (
    <div className="mx-auto max-w-4xl pb-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Informe en una hoja</h1>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-panel p-4 shadow-sm">
        <label className="flex min-w-[200px] flex-1 flex-col text-sm font-medium text-slate-700">
          Elaborado por
          <input
            type="text"
            value={manualDraft.preparedByName}
            onChange={(e) => setManualDraft((d) => ({ ...d, preparedByName: e.target.value }))}
            placeholder="Nombre completo"
            className="mt-1 rounded-md border border-slate-300 px-3 py-2 text-base"
            maxLength={200}
            autoComplete="name"
          />
        </label>
        <label className="flex min-w-[180px] flex-col text-sm font-medium text-slate-700">
          Datos del calendario
          <select
            value={auditRangeMonths}
            onChange={(e) => setAuditRangeMonths(Number(e.target.value))}
            className="mt-1 rounded-md border border-slate-300 bg-panel px-3 py-2 text-base"
          >
            <option value={1}>Último mes</option>
            <option value={3}>3 meses</option>
            <option value={6}>6 meses</option>
            <option value={12}>1 año</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary px-5 py-2.5 text-base" onClick={loadBoardData} disabled={loading}>
            {loading ? <LoadingSpinner size="sm" text="Cargando…" /> : "Traer datos del tablero"}
          </button>
          <button type="button" className="btn btn-secondary px-5 py-2.5 text-base" onClick={handlePrint}>
            Imprimir / PDF
          </button>
        </div>
        {reportData && (
          <button
            type="button"
            className="text-sm text-sky-700 underline"
            onClick={refreshAutoOnly}
            disabled={loading}
          >
            Actualizar solo datos automáticos
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <strong>No se pudo</strong>: {error}
        </div>
      )}

      {reportData && (
        <p className="mb-3 text-sm text-slate-500">
          Datos incorporados el {new Date(reportData.generatedAt).toLocaleString("es")}.
          <button type="button" className="ml-2 text-sky-700 underline" onClick={applySuggestedNarrative} disabled={!reportData.summary}>
            Insertar texto de ejemplo en el cuerpo
          </button>
        </p>
      )}

      {reportData && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-panel p-4 shadow-sm">
          <p className="text-sm font-semibold text-slate-800">Encuestas de satisfacción en el informe</p>
          <p className="mt-1 text-xs text-slate-600">
            Marque hasta {MAX_EMBEDDED_SURVEYS} mediciones del mismo periodo que el calendario arriba. Se incluirán la tabla de
            resultados y las gráficas en la vista previa y al imprimir o guardar PDF (el documento puede ocupar varias páginas).
          </p>
          {reportData.surveyInstancesInRange.length === 0 ? (
            <p className="mt-3 text-sm text-amber-800">
              No hay encuestas de satisfacción en ese periodo. Amplíe «Datos del calendario» y pulse «Traer datos del tablero» de
              nuevo.
            </p>
          ) : (
            <ul className="mt-3 max-h-52 space-y-2 overflow-y-auto rounded-lg border border-slate-100 bg-slate-50/80 p-3">
              {reportData.surveyInstancesInRange.map((inst) => {
                const checked = manualDraft.embeddedSurveyInstanceIds.includes(inst.id);
                const atCap =
                  manualDraft.embeddedSurveyInstanceIds.length >= MAX_EMBEDDED_SURVEYS && !checked;
                return (
                  <li key={inst.id}>
                    <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-800">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={checked}
                        disabled={atCap}
                        onChange={(e) => toggleEmbeddedSurvey(inst.id, e.target.checked)}
                      />
                      <span>
                        {surveyInstancePickerLabel(inst, formNameById.get(inst.form_id) ?? "Encuesta")}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {embeddedSurveyLoading && manualDraft.embeddedSurveyInstanceIds.length > 0 && (
            <p className="mt-2 text-xs text-slate-500">Cargando tablas y gráficas para vista previa…</p>
          )}
        </div>
      )}

      {/* Una sola hoja: tamaño A4 en pantalla, contenido compacto para impresión */}
      <div className="rounded-xl border-2 border-stone-300/80 bg-soft-card p-3 sm:p-4 print:border-0 print:bg-white print:p-0">
        <div
          ref={printRef}
          className="sheet-one-page mx-auto flex min-h-0 w-full max-w-[210mm] flex-col bg-panel px-8 py-8 shadow-lg print:max-w-none print:bg-white print:shadow-none print:py-6"
          style={{ boxSizing: "border-box" }}
        >
          <header className="border-b-2 border-slate-800 pb-3 text-center">
            <input
              className="w-full border-none bg-transparent text-center text-lg font-bold uppercase tracking-wide text-slate-900 outline-none placeholder:text-slate-400"
              value={manualDraft.documentTitle}
              onChange={(e) => setManualDraft((d) => ({ ...d, documentTitle: e.target.value }))}
              aria-label="Institución"
            />
            <input
              className="mt-1 w-full border-none bg-transparent text-center text-xs text-slate-600 outline-none placeholder:text-slate-400"
              value={manualDraft.documentSubtitle}
              onChange={(e) => setManualDraft((d) => ({ ...d, documentSubtitle: e.target.value }))}
              aria-label="Línea institucional"
            />
            <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>
                Fecha: {reportData ? new Date(reportData.generatedAt).toLocaleDateString("es", { dateStyle: "long" }) : new Date().toLocaleDateString("es", { dateStyle: "long" })}
              </span>
              {manualDraft.preparedByName.trim() ? (
                <span>
                  <span className="text-slate-500">Elaborado por:</span> {manualDraft.preparedByName.trim()}
                </span>
              ) : (
                <span className="text-amber-800">Indique quién elabora el informe arriba.</span>
              )}
            </div>
          </header>

          <section className="mt-5 flex-1">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Asunto / referencia</label>
            <input
              className="mt-1 w-full border-b border-slate-300 py-1 text-sm text-slate-900 outline-none focus:border-sky-500"
              value={manualDraft.subject}
              onChange={(e) => setManualDraft((d) => ({ ...d, subject: e.target.value }))}
              placeholder="Ej. Seguimiento trimestral de calidad"
            />
          </section>

          <section className="mt-4">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Contenido del informe</label>
            <textarea
              className="mt-1 w-full resize-none rounded border border-slate-200 bg-soft p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 print:bg-white"
              rows={8}
              value={manualDraft.narrative}
              onChange={(e) => setManualDraft((d) => ({ ...d, narrative: e.target.value }))}
              placeholder="Redacte aquí el informe: objetivos, hallazgos o comentarios del equipo."
            />
          </section>

          {manualDraft.embeddedSurveyInstanceIds.length > 0 && (
            <section className="mt-5 border-t border-slate-300 pt-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Encuestas de satisfacción (tablas y gráficas)
              </p>
              {manualDraft.embeddedSurveyInstanceIds.map((sid) => {
                const data = embeddedSurveyData[sid];
                if (data === undefined && embeddedSurveyLoading) {
                  return (
                    <div key={sid} className="report-survey-embed mt-4 text-sm text-slate-500">
                      Cargando encuesta…
                    </div>
                  );
                }
                if (!data) {
                  return (
                    <div key={sid} className="report-survey-embed mt-4 text-sm text-red-700">
                      No se pudo cargar una encuesta seleccionada. Desmárquela y vuelva a intentar.
                    </div>
                  );
                }
                return (
                  <div
                    key={sid}
                    className="report-survey-embed mt-4 rounded-lg border border-slate-200 bg-panel p-3 print:border-slate-300 print:bg-white print:p-2"
                  >
                    <SurveyResultsCard instanceData={data} compact />
                  </div>
                );
              })}
            </section>
          )}

          <section className="mt-4 border-t border-dashed border-slate-300 pt-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Datos de respaldo (tablero — automático)</p>
            <pre className="mt-2 max-h-[220px] overflow-auto whitespace-pre-wrap font-sans text-[9px] leading-snug text-slate-800 print:max-h-none print:overflow-visible print:text-[8.5pt]">
              {autoLines ?? "Pulse «Traer datos del tablero» para incorporar aquí el resumen de encuestas, alertas y calendario."}
            </pre>
          </section>

          <section className="mt-4">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Seguimiento o acuerdos</label>
            <textarea
              className="mt-1 w-full resize-none rounded border border-slate-200 bg-soft p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 print:bg-white"
              rows={4}
              value={manualDraft.followUp}
              onChange={(e) => setManualDraft((d) => ({ ...d, followUp: e.target.value }))}
              placeholder="Opcional: próximos pasos, responsables o fechas."
            />
          </section>

          <footer className="mt-auto border-t border-slate-200 pt-3 text-center text-[9px] text-slate-400">
            Documento generado con el Tablero de Comando Digital. Las encuestas incluidas y el bloque «Datos de respaldo» reflejan
            información del sistema a la fecha indicada; el texto libre es responsabilidad de quien firma.
          </footer>
        </div>
      </div>

      <p className="mt-4 text-center text-xs text-slate-500">
        <button
          type="button"
          className="text-sky-700 underline"
          onClick={() =>
            setManualDraft((d) => ({
              ...d,
              documentTitle: defaultManualDraft().documentTitle,
              documentSubtitle: defaultManualDraft().documentSubtitle,
            }))
          }
        >
          Restaurar encabezado institucional por defecto
        </button>
      </p>
    </div>
  );
}

import { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  getVisitData,
  getVisitsSummary,
  deleteVisit,
  listCareLevels,
  type VisitSummary,
  type VisitStandard,
  type VisitCriterion,
  type CareLevel,
} from "../lib/api";
import {
  buildMeasurementExport,
  downloadMeasurementHtml,
  downloadMeasurementJson,
  downloadMeasurementWord,
  downloadMeasurementPdf,
  type MeasurementExportFormat,
} from "../lib/measurementExport";
import { LoadingSpinner } from "../components/LoadingSpinner";

function visitKey(v: VisitSummary) {
  return `${v.evaluation_date}|${v.care_level_id ?? ""}|${v.evaluator_label ?? ""}|${v.session_key ?? "default"}`;
}

function visitBaseKey(v: VisitSummary) {
  return `${v.evaluation_date}|${v.care_level_id ?? ""}|${v.evaluator_label ?? ""}`;
}

type VisitKind = "medicion" | "seguimiento";

function parseVisitKindAndEvaluator(v: VisitSummary): { kind: VisitKind; evaluator: string } {
  const raw = (v.evaluator_label || "").trim();
  if (raw.startsWith("[S]")) return { kind: "seguimiento", evaluator: raw.replace(/^\[S\]\s*/i, "") };
  if (raw.startsWith("[M]")) return { kind: "medicion", evaluator: raw.replace(/^\[M\]\s*/i, "") };
  return { kind: "medicion", evaluator: raw };
}

export function MedicionesGuardadasPage() {
  const [careLevels, setCareLevels] = useState<CareLevel[]>([]);
  const [chartFilter, setChartFilter] = useState<string>("");
  const [summaryData, setSummaryData] = useState<VisitSummary[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  type SlotState = {
    visit: VisitSummary | null;
    visitData: VisitStandard[] | null;
    totalCriteriaInSystem: number | null;
    chartData: VisitSummary[];
    loading: boolean;
  };
  const [slots, setSlots] = useState<SlotState[]>([
    { visit: null, visitData: null, totalCriteriaInSystem: null, chartData: [], loading: false },
    { visit: null, visitData: null, totalCriteriaInSystem: null, chartData: [], loading: false },
  ]);

  useEffect(() => {
    listCareLevels().then((r) => setCareLevels(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      setSummaryLoading(true);
      setError(null);
      try {
        const res = await getVisitsSummary({
          care_level_id: chartFilter || undefined,
          limit: 80,
        });
        setSummaryData(res.items);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error");
      } finally {
        setSummaryLoading(false);
      }
    })();
  }, [chartFilter]);

  const slotsVisitKeys = useMemo(
    () => slots.map((s) => (s.visit ? visitKey(s.visit) : "")).join("|"),
    [slots]
  );

  const sessionLabelByVisitKey = useMemo(() => {
    const grouped = new Map<string, VisitSummary[]>();
    for (const v of summaryData) {
      const key = visitBaseKey(v);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(v);
    }
    const labels = new Map<string, string>();
    for (const items of grouped.values()) {
      const sorted = [...items].sort((a, b) => (a.session_key || "default").localeCompare(b.session_key || "default"));
      let m = 0;
      let s = 0;
      for (const v of sorted) {
        const kind = parseVisitKindAndEvaluator(v).kind;
        if ((v.session_key || "default") === "default") {
          labels.set(visitKey(v), "Principal");
        } else if (kind === "seguimiento") {
          s += 1;
          labels.set(visitKey(v), `S${s}`);
        } else {
          m += 1;
          labels.set(visitKey(v), `M${m}`);
        }
      }
    }
    return labels;
  }, [summaryData]);

  useEffect(() => {
    slots.forEach((slot, i) => {
      if (!slot.visit) {
        setSlots((prev) => {
          const next = [...prev];
          if (next[i].visitData !== null || next[i].chartData.length) {
            next[i] = { ...next[i], visitData: null, totalCriteriaInSystem: null, chartData: [], loading: false };
          }
          return next;
        });
        return;
      }
      const visit = slot.visit;
      setSlots((prev) => {
        const next = [...prev];
        next[i] = { ...next[i], loading: true };
        return next;
      });
      Promise.all([
        getVisitData(
          visit.evaluation_date,
          visit.care_level_id,
          visit.evaluator_label ?? "",
          visit.session_key ?? null
        ),
        getVisitsSummary({
          care_level_id: visit.care_level_id || undefined,
          evaluator_label: visit.evaluator_label ?? "",
          session_key: visit.session_key ?? "default",
          limit: 50,
        }),
      ])
        .then(([visitRes, summaryRes]) => {
          const cid = visit.care_level_id;
          const chartItems = cid ? summaryRes.items : summaryRes.items.filter((v) => !v.care_level_id);
          setSlots((prev) => {
            const next = [...prev];
            if (next[i]?.visit && visitKey(next[i].visit!) === visitKey(visit)) {
              next[i] = { visit: next[i].visit, visitData: visitRes.items, totalCriteriaInSystem: visitRes.total_criteria ?? null, chartData: chartItems, loading: false };
            }
            return next;
          });
        })
        .catch(() => {
          setSlots((prev) => {
            const next = [...prev];
            next[i] = { ...next[i], visitData: [], totalCriteriaInSystem: null, chartData: [], loading: false };
            return next;
          });
        });
    });
  }, [slotsVisitKeys]);

  const handleDragStart = (e: React.DragEvent, visit: VisitSummary) => {
    e.dataTransfer.setData("visit", JSON.stringify(visit));
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (e: React.DragEvent, slotIdx: number) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("visit");
    if (!raw) return;
    try {
      const visit = JSON.parse(raw) as VisitSummary;
      setSlots((prev) => {
        const next = [...prev];
        next[slotIdx] = { ...next[slotIdx], visit };
        return next;
      });
    } catch {}
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const clearSlot = (slotIdx: number) => {
    setSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = { visit: null, visitData: null, totalCriteriaInSystem: null, chartData: [], loading: false };
      return next;
    });
  };

  const addSlot = () => {
    setSlots((prev) => [...prev, { visit: null, visitData: null, totalCriteriaInSystem: null, chartData: [], loading: false }]);
  };

  const removeSlot = (slotIdx: number) => {
    if (slots.length <= 2) return;
    setSlots((prev) => prev.filter((_, i) => i !== slotIdx));
  };

  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState<{ baseKey: string; kind: MeasurementExportFormat } | null>(null);

  const exportMeasurementBundle = async (visit: VisitSummary, kind: MeasurementExportFormat) => {
    const baseKey = visitBaseKey(visit);
    setExporting({ baseKey, kind });
    setError(null);
    try {
      const payload = await buildMeasurementExport(summaryData, visit);
      if (kind === "json") downloadMeasurementJson(payload, visit);
      else if (kind === "html") downloadMeasurementHtml(payload, visit);
      else if (kind === "word") downloadMeasurementWord(payload, visit);
      else await downloadMeasurementPdf(payload, visit);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo exportar la medición.");
    } finally {
      setExporting(null);
    }
  };
  const handleDeleteMeasurement = async (visit: VisitSummary) => {
    if (
      !confirm(
        "¿Borrar esta medición? Se eliminarán todos los criterios evaluados para esta fecha, centro y evaluador indicados. No se puede deshacer."
      )
    )
      return;
    const key = visitKey(visit);
    setDeletingKey(key);
    setError(null);
    try {
      await deleteVisit(visit.evaluation_date, visit.care_level_id ?? undefined, visit.evaluator_label ?? "");
      setSlots((prev) =>
        prev.map((s) =>
          s.visit && visitKey(s.visit) === key
            ? { visit: null, visitData: null, totalCriteriaInSystem: null, chartData: [], loading: false }
            : s
        )
      );
      const res = await getVisitsSummary({ care_level_id: chartFilter || undefined, limit: 80 });
      setSummaryData(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al borrar");
    } finally {
      setDeletingKey(null);
    }
  };

  return (
    <div className="grid gap-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Mediciones guardadas</h1>
      </motion.div>

      <div className="flex flex-wrap gap-2">
        <Link to="/estandares" className="btn btn-secondary text-sm">
          ← Registrar nueva medición
        </Link>
      </div>

      {error && (
        <motion.div
          className="card border-red-200 bg-red-50 text-red-800"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          <b>Error</b>: {error}
        </motion.div>
      )}

      {/* Filtro y mini tarjetas */}
      <motion.div className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
          <h3 className="font-semibold text-slate-800">Mediciones</h3>
          <label className="flex items-center gap-2">
            <span className="text-sm text-slate-600">Centro:</span>
            <select
              value={chartFilter}
              onChange={(e) => setChartFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">Todos</option>
              {careLevels.map((cl) => (
                <option key={cl.id} value={cl.id}>
                  {cl.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {summaryLoading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner size="sm" text="Cargando..." />
          </div>
        ) : summaryData.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No hay mediciones guardadas.</p>
        ) : (
          <div className="grid gap-3 max-h-[min(52vh,520px)] overflow-y-auto pr-1">
            {summaryData.map((v) => {
              const key = visitKey(v);
              const meta = parseVisitKindAndEvaluator(v);
              const sessionShort = sessionLabelByVisitKey.get(key) || (v.session_key === "default" ? "Principal" : "Espacio");
              return (
                <motion.div
                  key={key}
                  draggable
                  onDragStart={(e) => handleDragStart(e, v)}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    const existingIdx = slots.findIndex((s) => s.visit && visitKey(s.visit) === key);
                    if (existingIdx >= 0) return;
                    const emptyIdx = slots.findIndex((s) => !s.visit);
                    const targetIdx = emptyIdx >= 0 ? emptyIdx : 0;
                    setSlots((prev) => {
                      const next = [...prev];
                      next[targetIdx] = { ...next[targetIdx], visit: v };
                      return next;
                    });
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    const existingIdx = slots.findIndex((s) => s.visit && visitKey(s.visit) === key);
                    if (existingIdx >= 0) return;
                    const emptyIdx = slots.findIndex((s) => !s.visit);
                    const targetIdx = emptyIdx >= 0 ? emptyIdx : 0;
                    setSlots((prev) => {
                      const next = [...prev];
                      next[targetIdx] = { ...next[targetIdx], visit: v };
                      return next;
                    });
                  }}
                  className="rounded-lg border border-slate-200 bg-panel p-4 shadow-sm hover:border-sky-300 hover:bg-sky-50/50 cursor-grab active:cursor-grabbing text-left transition-colors"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800">{v.evaluation_date}</p>
                      <p className="text-sm text-slate-600 truncate" title={v.care_level_name}>
                        {v.care_level_name}
                      </p>
                      <p className="text-sm text-sky-800 truncate" title={v.evaluator_label || undefined}>
                        {v.evaluator_label || "—"}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {meta.kind === "seguimiento" ? "Seguimiento" : "Medición"} · {sessionShort} · cumplimiento {v.compliance_pct}%
                      </p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.div>

      {/* Espacios de expansión */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={addSlot}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 text-slate-600 hover:border-sky-400 hover:text-sky-600 text-sm transition-colors"
        >
          <span className="text-lg leading-none">+</span>
          Añadir espacio
        </button>
      </div>
      <div
        className="grid gap-4 items-start"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))" }}
      >
        {slots.map((slot, idx) => (
          <ExpansionSlot
            key={idx}
            slotNumber={idx + 1}
            visit={slot.visit}
            sessionShortLabel={slot.visit ? sessionLabelByVisitKey.get(visitKey(slot.visit)) : undefined}
            visitData={slot.visitData}
            totalCriteriaInSystem={slot.totalCriteriaInSystem}
            loading={slot.loading}
            chartData={slot.chartData}
            canRemove={slots.length > 2}
            deleting={slot.visit ? deletingKey === visitKey(slot.visit) : false}
            onDrop={(e) => handleDrop(e, idx)}
            onDragOver={handleDragOver}
            onClear={() => clearSlot(idx)}
            onRemove={() => removeSlot(idx)}
            onDeleteMeasurement={slot.visit ? () => handleDeleteMeasurement(slot.visit!) : undefined}
            onExport={slot.visit ? (fmt) => exportMeasurementBundle(slot.visit!, fmt) : undefined}
            exporting={
              slot.visit && exporting?.baseKey === visitBaseKey(slot.visit)
                ? exporting.kind
                : null
            }
          />
        ))}
      </div>
    </div>
  );
}

function ExpansionSlot({
  slotNumber,
  visit,
  sessionShortLabel,
  visitData,
  totalCriteriaInSystem,
  loading,
  chartData,
  canRemove,
  deleting,
  exporting,
  onDrop,
  onDragOver,
  onClear,
  onRemove,
  onDeleteMeasurement,
  onExport,
}: {
  slotNumber: number;
  visit: VisitSummary | null;
  sessionShortLabel?: string;
  visitData: VisitStandard[] | null;
  totalCriteriaInSystem: number | null;
  loading: boolean;
  chartData: VisitSummary[];
  canRemove: boolean;
  deleting?: boolean;
  exporting: MeasurementExportFormat | null;
  onDrop: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onClear: () => void;
  onRemove: () => void;
  onDeleteMeasurement?: () => void;
  onExport?: (format: MeasurementExportFormat) => void;
}) {
  const [exportFormat, setExportFormat] = useState<MeasurementExportFormat>("html");
  const totalCriteriaInVisit = visitData?.reduce((acc, s) => acc + s.criteria.length, 0) ?? 0;
  const displayTotal = totalCriteriaInSystem ?? totalCriteriaInVisit;

  function criterionDecision(c: VisitCriterion): "yes" | "no" | "na" | "pending" {
    const f = c.finding;
    if (!f) return "pending";
    const ordered = [f.cumple_1, f.cumple_2, f.cumple_3, f.observacion_1, f.observacion_2, f.observacion_3, f.cumple];
    const firstBinary = ordered.find((v) => v === 0 || v === 1);
    if (firstBinary === 1) return "yes";
    if (firstBinary === 0) return "no";
    if (ordered.some((v) => v === 2)) return "na";
    return "pending";
  }

  function segmentForCriterion(standard: VisitStandard, c: VisitCriterion): string {
    const sec = (c.section_header || "").trim().toUpperCase();
    if (standard.code === "EXTRAMUROS") {
      if (sec === "ATENCIÓN PRENATAL") return "Durante el embarazo";
      if (sec === "ATENCIÓN DEL PUERPERIO") return "Puerperio";
      if (sec === "ATENCIÓN AL NEONATO") return "Atención al neonato";
      if (sec === "ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS") return "Niños 29 días a <5 años";
      return "Extramuros (otros)";
    }
    if (standard.code === "EMB") return "Durante el embarazo";
    if (standard.code === "PARTO") return "Durante el parto";
    if (standard.code === "PUERP") return "Puerperio";
    if (standard.code === "NEON_CE") return "Atención al neonato";
    if (standard.code === "LACT_5") return "Niños 29 días a <5 años";
    return "Otros estándares";
  }

  const segmentRows = useMemo(() => {
    const rows = new Map<string, { segment: string; si: number; no: number; na: number; totalAplicable: number }>();
    for (const standard of visitData ?? []) {
      for (const c of standard.criteria) {
        const segment = segmentForCriterion(standard, c);
        const existing = rows.get(segment) ?? { segment, si: 0, no: 0, na: 0, totalAplicable: 0 };
        const decision = criterionDecision(c);
        if (decision === "yes") {
          existing.si += 1;
          existing.totalAplicable += 1;
        } else if (decision === "no") {
          existing.no += 1;
          existing.totalAplicable += 1;
        } else if (decision === "na") {
          existing.na += 1;
        }
        rows.set(segment, existing);
      }
    }
    const order = [
      "Durante el embarazo",
      "Durante el parto",
      "Puerperio",
      "Atención al neonato",
      "Niños 29 días a <5 años",
      "Extramuros (otros)",
      "Otros estándares",
    ];
    return [...rows.values()]
      .filter((r) => r.totalAplicable > 0 || r.na > 0)
      .map((r) => ({
        ...r,
        pct: r.totalAplicable > 0 ? Math.round((r.si / r.totalAplicable) * 1000) / 10 : null,
      }))
      .sort((a, b) => {
        const ia = order.indexOf(a.segment);
        const ib = order.indexOf(b.segment);
        if (ia === -1 && ib === -1) return a.segment.localeCompare(b.segment, "es");
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      });
  }, [visitData]);

  const yesCount = segmentRows.reduce((acc, r) => acc + r.si, 0);
  const noCount = segmentRows.reduce((acc, r) => acc + r.no, 0);
  const naCount = segmentRows.reduce((acc, r) => acc + r.na, 0);
  const filledCount = yesCount + noCount;
  const effectiveTotal = Math.max(displayTotal - naCount, 0);
  const pct = effectiveTotal > 0 ? Math.round((filledCount / effectiveTotal) * 100) : 0;

  const isEmpty = !visit;

  const siNoDataVisit = yesCount + noCount > 0 ? [{ name: "Sí", value: yesCount, fill: "#22c55e" }, { name: "No", value: noCount, fill: "#ef4444" }] : [];

  return (
    <motion.div
      layout
      className={`card flex flex-col overflow-hidden ${isEmpty ? "min-h-[100px]" : "min-h-[420px]"}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { type: "spring", stiffness: 300, damping: 30 } }}
      onDrop={onDrop}
      onDragOver={onDragOver}
    >
      <div className="flex items-center justify-between gap-2 mb-2 flex-shrink-0">
        <h3 className="font-semibold text-slate-800 text-sm">Espacio {slotNumber}</h3>
        <div className="flex items-center gap-2">
          {visit && (
            <button
              type="button"
              onClick={onClear}
              className="text-xs text-slate-500 hover:text-sky-600"
              title="Quitar medición de este espacio"
            >
              Quitar
            </button>
          )}
          {canRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="text-xs text-slate-500 hover:text-red-600"
              title="Eliminar este espacio"
            >
              Borrar espacio
            </button>
          )}
        </div>
      </div>

      {!visit ? (
        <div
          className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-200 bg-soft-card text-slate-500 text-sm py-6 px-4"
        >
          <p className="mb-0.5">Arrastra una medición aquí</p>
          <p className="text-xs">o haz clic en una tarjeta de arriba</p>
        </div>
      ) : loading ? (
        <div className="flex-1 flex justify-center items-center py-12">
          <LoadingSpinner size="md" text="Cargando..." />
        </div>
      ) : (
        <div className="flex-1 overflow-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-800">
                {visit.evaluation_date} · {visit.care_level_name}
                {visit.evaluator_label ? (
                  <span className="block text-xs font-normal text-sky-800 mt-0.5">Evaluador: {visit.evaluator_label}</span>
                ) : null}
                {sessionShortLabel ? (
                  <span className="block text-xs font-normal text-slate-600 mt-0.5">Espacio: {sessionShortLabel}</span>
                ) : null}
              </p>
              <p className="text-xs text-slate-500">
                {filledCount}/{effectiveTotal} criterios aplicables ({pct}%)
              </p>
              {(filledCount > 0 || naCount > 0) && (
                <p className="text-xs font-medium text-slate-600 mt-0.5">
                  Sí: <span className="text-green-600">{yesCount}</span>
                  {" · "}
                  No: <span className="text-red-600">{noCount}</span>
                  {" · "}
                  N/A: <span className="text-amber-700">{naCount}</span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onExport && (
                <>
                  <select
                    value={exportFormat}
                    onChange={(e) => setExportFormat(e.target.value as MeasurementExportFormat)}
                    disabled={!!exporting}
                    className="rounded-md border border-slate-300 bg-panel px-2 py-1.5 text-xs text-slate-700 disabled:opacity-60 max-w-[200px]"
                    aria-label="Formato de descarga"
                  >
                    <option value="html">HTML (predeterminado)</option>
                    <option value="word">Word (.doc)</option>
                    <option value="pdf">PDF (.pdf)</option>
                    <option value="json">JSON (respaldo técnico)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onExport(exportFormat)}
                    disabled={!!exporting}
                    className="btn border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs py-1.5 disabled:opacity-60"
                  >
                    {exporting === exportFormat ? "Exportando…" : "Descargar"}
                  </button>
                </>
              )}
              <Link
                to={`/estandares?date=${encodeURIComponent(visit.evaluation_date)}&place=${encodeURIComponent(visit.care_level_id ?? "")}&visitType=${encodeURIComponent(parseVisitKindAndEvaluator(visit).kind)}${visit.evaluator_label ? `&evaluator=${encodeURIComponent(parseVisitKindAndEvaluator(visit).evaluator)}` : ""}${visit.session_key && visit.session_key !== "default" ? `&sessionKey=${encodeURIComponent(visit.session_key)}` : ""}`}
                className="btn btn-primary text-xs py-1.5"
              >
                Editar
              </Link>
              {onDeleteMeasurement && (
                <button
                  type="button"
                  onClick={onDeleteMeasurement}
                  disabled={deleting}
                  className="btn border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs py-1.5 disabled:opacity-60"
                >
                  {deleting ? "Borrando…" : "Borrar medición"}
                </button>
              )}
            </div>
          </div>

          {/* Sí / No de esta visita */}
          {siNoDataVisit.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600">Criterios aplicables Sí / No (esta visita)</p>
              <div className="flex flex-wrap items-center gap-4">
                <div className="h-[120px] w-[120px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={siNoDataVisit}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={28}
                        outerRadius={44}
                        paddingAngle={2}
                        label={({ name, value }) => `${name}: ${value}`}
                      >
                        {siNoDataVisit.map((entry, i) => (
                          <Cell key={i} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number, name: string) => [val, name]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Cumplimiento por segmento (excluye criterios "No aplica") */}
          {segmentRows.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600">Cumplimiento por segmento</p>
              <div className="overflow-x-auto border border-stone-200 rounded-lg">
                <table className="w-full border-collapse text-xs" style={{ minWidth: 360 }}>
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="text-left px-2 py-1.5 border border-stone-200 font-semibold text-slate-800">Segmento</th>
                      <th colSpan={5} className="text-center px-1 py-1 border border-stone-200 font-semibold text-amber-800 bg-amber-50">
                        Criterios evaluables
                      </th>
                    </tr>
                    <tr className="bg-slate-50">
                      <th className="px-2 py-1 border border-stone-200 text-slate-600" />
                      <th className="px-1 py-0.5 border border-stone-200 text-slate-600">Evaluables</th>
                      <th className="px-1 py-0.5 border border-stone-200 text-slate-600 bg-amber-100">Sí</th>
                      <th className="px-1 py-0.5 border border-stone-200 text-slate-600">No</th>
                      <th className="px-1 py-0.5 border border-stone-200 text-slate-600">N/A</th>
                      <th className="px-1 py-0.5 border border-stone-200 text-slate-600">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {segmentRows.map((row) => (
                      <tr key={row.segment} className="bg-panel hover:bg-slate-50/50">
                        <td className="px-2 py-1.5 border border-stone-200 font-medium text-slate-800">{row.segment}</td>
                        <td className="px-1 py-1 border border-stone-200 text-center">{row.totalAplicable}</td>
                        <td className="px-1 py-1 border border-stone-200 text-center font-medium bg-amber-50 text-amber-900">{row.si}</td>
                        <td className="px-1 py-1 border border-stone-200 text-center text-red-600">{row.no}</td>
                        <td className="px-1 py-1 border border-stone-200 text-center text-amber-700">{row.na}</td>
                        <td className="px-1 py-1 border border-stone-200 text-center font-medium">{row.pct != null ? `${row.pct}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[10px] text-slate-500">
                Los criterios marcados como <strong>No aplica</strong> no entran en el cálculo del porcentaje.
              </p>
            </div>
          )}

          {segmentRows.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600">Cumplimiento por segmento (%)</p>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={segmentRows.map((r) => ({
                      name: r.segment.length > 14 ? `${r.segment.slice(0, 14)}…` : r.segment,
                      "Cumplimiento %": r.pct ?? undefined,
                    }))}
                    margin={{ top: 8, right: 8, left: 4, bottom: 24 }}
                    barCategoryGap="20%"
                    barGap={4}
                  >
                    <CartesianGrid strokeDasharray="2 2" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} width={28} />
                    <Tooltip
                      formatter={(val: number) => [`${val}%`, ""]}
                      labelFormatter={(label) =>
                        `Segmento: ${segmentRows.find((r) => (r.segment.length > 14 ? `${r.segment.slice(0, 14)}…` : r.segment) === label)?.segment ?? label}`
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Cumplimiento %" fill="#d97706" name="Cumplimiento %" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Gráficas */}
          {chartData.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-slate-600">Evolución del cumplimiento (%)</p>
              <div className="h-[160px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={[...chartData].reverse().map((v) => ({
                      fecha: v.evaluation_date,
                      cumplimiento: v.compliance_pct,
                    }))}
                    margin={{ top: 4, right: 4, left: 4, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="2 2" stroke="#e2e8f0" />
                    <XAxis dataKey="fecha" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} width={28} />
                    <Tooltip
                      formatter={(val: number) => [`${val}%`, "Cumplimiento"]}
                      labelFormatter={(l) => `Fecha: ${l}`}
                    />
                    <Line
                      type="monotone"
                      dataKey="cumplimiento"
                      stroke="#0ea5e9"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Respuestas / Criterios */}
          <div>
            <p className="text-sm font-medium text-slate-600 mb-2">Respuestas por criterio</p>
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {visitData?.map((standard) => (
                <div key={standard.id} className="rounded-lg border border-stone-200 bg-soft-card p-3">
                  <p className="text-sm font-semibold text-slate-700 mb-2">
                    {standard.name} <span className="text-slate-500">({standard.code})</span>
                  </p>
                  <div className="space-y-2">
                    {standard.criteria.map((c: VisitCriterion) => {
                      const decision = criterionDecision(c);
                      const obs = c.finding?.observation ?? "";
                      return (
                        <div
                          key={c.id}
                          className="flex flex-col sm:flex-row sm:items-center gap-1.5 py-2 px-2 bg-soft rounded text-sm"
                        >
                          <span className="font-medium text-slate-700 flex-1 min-w-0">{c.name}</span>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-medium ${
                                decision === "yes"
                                  ? "bg-green-100 text-green-800"
                                  : decision === "no"
                                    ? "bg-red-100 text-red-800"
                                    : decision === "na"
                                      ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {decision === "yes" ? "Sí" : decision === "no" ? "No" : decision === "na" ? "N/A" : "—"}
                            </span>
                            {obs && (
                              <span className="text-xs text-slate-600 break-words max-w-full" title={obs}>
                                {obs}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

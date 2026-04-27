import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  listSurveyForms,
  listSurveyInstances,
  getSurveyInstance,
  createSurveyInstance,
  saveSurveyInstanceResponses,
  addSurveyObservationOption,
  removeSurveyObservationStaff,
  listCareLevels,
  type SurveyForm,
  type SurveyInstance,
  type SurveyInstanceRow,
  type SurveyFormQuestion,
  type CareLevel,
} from "../lib/api";
import { LoadingSpinner } from "../components/LoadingSpinner";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

const MAX_RESPONDENTS = 100;

const SCALE_LABELS = ["Muy bien", "Bien", "Regular", "Mal"];
const YES_NO_LABELS = ["SI", "NO"];

/** Tooltip personalizado que muestra Mal/Regular/Bien/Muy bien o Sí/No con su % */
function SurveyChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length || !label) return null;
  const scaleItems = payload.filter((p) => SCALE_LABELS.includes(p.name));
  const yesNoItems = payload.filter((p) => YES_NO_LABELS.includes(p.name.toUpperCase()));
  const labels = scaleItems.length > 0 ? SCALE_LABELS : yesNoItems.length > 0 ? YES_NO_LABELS : [];
  return (
    <div className="bg-panel border border-stone-200 rounded-lg shadow-lg px-3 py-2 text-sm max-w-[280px]">
      <p className="font-semibold text-slate-700 mb-2">{label}</p>
      <div className="space-y-1">
        {labels.map((lbl) => {
          const p = payload.find((x) => x.name.toUpperCase() === lbl.toUpperCase());
          if (!p) return null;
          return (
            <p key={lbl} className="flex justify-between gap-4" style={{ color: p.color }}>
              <span>{lbl}:</span> <span className="font-medium">{p.value}%</span>
            </p>
          );
        })}
      </div>
    </div>
  );
}

/** Textarea para especificar: crece al escribir, texto se acumula hacia abajo */
function Q17SpecInput({
  value,
  onChange,
  respondentIndex,
  placeholder = "Especificar...",
}: {
  value: string;
  onChange: (v: string) => void;
  respondentIndex: number;
  placeholder?: string;
}) {
  const [local, setLocal] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setLocal(value);
  }, [value]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(36, el.scrollHeight)}px`;
  }, [local]);

  return (
    <textarea
      ref={textareaRef}
      value={local}
      onChange={(e) => {
        const v = e.target.value;
        setLocal(v);
        onChange(v);
      }}
      onMouseDown={(e) => e.stopPropagation()}
      autoComplete="off"
      placeholder={placeholder}
      rows={1}
      className="w-full min-h-[36px] min-w-[110px] px-2 py-1 text-sm border border-stone-300 rounded focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500/30 select-text text-left placeholder:text-slate-400 resize-none overflow-hidden"
      style={{
        color: "#1e293b",
        WebkitTextFillColor: "#1e293b",
        backgroundColor: "#faf5ec",
        caretColor: "#1e293b",
      }}
    />
  );
}

export function SurveysPage() {
  const [forms, setForms] = useState<SurveyForm[]>([]);
  const [instances, setInstances] = useState<SurveyInstance[]>([]);
  const [careLevels, setCareLevels] = useState<CareLevel[]>([]);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const instanceParam = searchParams.get("instance");
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(instanceParam);
  const [instanceData, setInstanceData] = useState<Awaited<ReturnType<typeof getSurveyInstance>> | null>(null);
  const [from, setFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState("");
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newCareLevelId, setNewCareLevelId] = useState<string | null>(null);
  const [newEvaluatorLabel, setNewEvaluatorLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listSurveyForms().then((r) => {
      setForms(r.items);
      if (r.items.length > 0 && !selectedFormId) setSelectedFormId(r.items[0].id);
    }).catch(() => {});
    listCareLevels().then((r) => setCareLevels(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedFormId) return;
    setLoading(true);
    listSurveyInstances({ form_id: selectedFormId, from, to: to || undefined })
      .then((r) => setInstances(r.items))
      .catch((e) => setError(e instanceof Error ? e.message : "Error"))
      .finally(() => setLoading(false));
  }, [selectedFormId, from, to]);

  useEffect(() => {
    if (!selectedInstanceId) {
      setInstanceData(null);
      return;
    }
    setLoading(true);
    getSurveyInstance(selectedInstanceId)
      .then(setInstanceData)
      .catch((e) => setError(e instanceof Error ? e.message : "Error"))
      .finally(() => setLoading(false));
  }, [selectedInstanceId]);

  useEffect(() => {
    if (!instanceParam) return;
    setSelectedInstanceId(instanceParam);
    getSurveyInstance(instanceParam)
      .then((data) => {
        setSelectedFormId(data.form_id);
      })
      .catch(() => {});
  }, [instanceParam]);

  const instancesForSelect = useMemo(() => {
    if (!selectedInstanceId || !instanceData || instanceData.id !== selectedInstanceId) return instances;
    if (instances.some((i) => i.id === selectedInstanceId)) return instances;
    return [
      {
        id: instanceData.id,
        form_id: instanceData.form_id,
        evaluation_date: instanceData.evaluation_date,
        care_level_id: instanceData.care_level_id,
        care_level_name: instanceData.care_level_name,
        evaluator_label: instanceData.evaluator_label,
      },
      ...instances,
    ];
  }, [instances, selectedInstanceId, instanceData]);

  const handleCreateInstance = async () => {
    if (!selectedFormId) return;
    setError(null);
    try {
      const ev = newEvaluatorLabel.trim();
      const { id } = await createSurveyInstance({
        form_id: selectedFormId,
        evaluation_date: newDate,
        care_level_id: newCareLevelId,
        evaluator_label: ev || undefined,
      });
      setSelectedInstanceId(id);
      setInstances((prev) => [
        {
          id,
          form_id: selectedFormId,
          evaluation_date: newDate,
          care_level_id: newCareLevelId,
          care_level_name: careLevels.find((c) => c.id === newCareLevelId)?.name ?? "Sin especificar",
          evaluator_label: ev || undefined,
        },
        ...prev,
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
  };

  return (
    <div className="grid gap-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Mediciones por encuestas</h1>
      </motion.div>

      {error && (
        <motion.div className="card border-red-200 bg-red-50 text-red-800" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <b>Error</b>: {error}
        </motion.div>
      )}

      <div className="card flex flex-wrap gap-4 items-end">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Formulario</label>
          <select
            value={selectedFormId ?? ""}
            onChange={(e) => {
              setSelectedFormId(e.target.value || null);
              setSelectedInstanceId(null);
            }}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm min-w-[200px]"
          >
            {forms.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Desde</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Hasta</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <Link to="/encuestas-resultados" className="btn btn-secondary text-sm">
          Ver encuestas guardadas y resultados →
        </Link>
      </div>

      <div className="grid lg:grid-cols-[280px_1fr] gap-4">
        <motion.div className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <h3 className="font-semibold text-slate-800 mb-3">Nueva encuesta</h3>
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs text-slate-600">Fecha</span>
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-600">Centro (opcional)</span>
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                DDRISS Guatemala, Área Central.
              </span>
              <select
                value={newCareLevelId ?? ""}
                onChange={(e) => setNewCareLevelId(e.target.value || null)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              >
                <option value="">Sin especificar</option>
                {careLevels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-600">Quién aplica / equipo (opcional)</span>
              <input
                type="text"
                value={newEvaluatorLabel}
                onChange={(e) => setNewEvaluatorLabel(e.target.value)}
                placeholder="Ej. Enfermería, Ana López…"
                maxLength={200}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                Misma fecha y centro: use un nombre distinto para no confundir encuestas.
              </span>
            </label>
            <button
              type="button"
              onClick={handleCreateInstance}
              className="btn btn-primary w-full text-sm"
              disabled={!selectedFormId}
            >
              Crear encuesta
            </button>
          </div>

          <h3 className="font-semibold text-slate-800 mt-6 mb-2">Encuesta a editar</h3>
          <p className="text-xs text-slate-500 mb-2">
            Elige una para llenar las respuestas. Ver lista completa en Resultados.
          </p>
          {loading ? (
            <LoadingSpinner size="sm" text="Cargando..." />
          ) : instancesForSelect.length === 0 ? (
            <p className="text-sm text-slate-500">No hay encuestas en el rango.</p>
          ) : (
            <select
              value={selectedInstanceId ?? ""}
              onChange={(e) => setSelectedInstanceId(e.target.value || null)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            >
              <option value="">— Seleccionar —</option>
              {instancesForSelect.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.evaluation_date} · {i.care_level_name}
                  {i.evaluator_label ? ` · ${i.evaluator_label}` : ""}
                </option>
              ))}
            </select>
          )}

          <Link
            to="/encuestas-resultados"
            className="block mt-4 text-sm text-sky-600 hover:text-sky-700 hover:underline"
          >
            Ver encuestas guardadas y resultados →
          </Link>
        </motion.div>

        <motion.div className="card overflow-hidden" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {!selectedInstanceId ? (
            <div className="flex flex-col items-center justify-center py-24 text-slate-500">
              <p>Selecciona o crea una encuesta para editar las respuestas.</p>
              <Link to="/encuestas-resultados" className="text-sky-600 hover:underline mt-2">
                Ver encuestas guardadas →
              </Link>
            </div>
          ) : !instanceData ? (
            <div className="flex justify-center py-24">
              <LoadingSpinner size="md" text="Cargando..." />
            </div>
          ) : (
            <SurveyGrid
              instanceData={instanceData}
              onSave={async (data) => {
                setSaving(true);
                try {
                  await saveSurveyInstanceResponses(selectedInstanceId!, data);
                  const updated = await getSurveyInstance(selectedInstanceId!);
                  setInstanceData(updated);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Error al guardar");
                } finally {
                  setSaving(false);
                }
              }}
              onAddObservation={async (questionId, text) => {
                const { id } = await addSurveyObservationOption(questionId, text);
                const updated = await getSurveyInstance(selectedInstanceId!);
                setInstanceData(updated);
                return id;
              }}
              onRemoveStaff={async (questionId, optionIds) => {
                await removeSurveyObservationStaff(questionId, optionIds);
                const updated = await getSurveyInstance(selectedInstanceId!);
                setInstanceData(updated);
              }}
              saving={saving}
            />
          )}
        </motion.div>
      </div>
    </div>
  );
}

type SurveyInstanceData = Awaited<ReturnType<typeof getSurveyInstance>>;

function SurveyGrid({
  instanceData,
  onSave,
  onAddObservation,
  onRemoveStaff,
  saving,
}: {
  instanceData: SurveyInstanceData;
  onSave: (data: { responses: { respondent_index: number; question_id: string; option_id: string }[]; observations?: { respondent_index: number; question_id: string; text: string }[] }) => Promise<void>;
  onAddObservation: (questionId: string, text: string) => Promise<string>;
  onRemoveStaff: (questionId: string, optionIds: string[]) => Promise<void>;
  saving: boolean;
}) {
  const [responses, setResponses] = useState<Map<string, Map<number, string>>>(new Map());
  const [respondentCount, setRespondentCount] = useState(
    Math.min(MAX_RESPONDENTS, Math.max(100, instanceData.respondentCount || 0))
  );
  const [newObsText, setNewObsText] = useState<Record<string, string>>({});
  const [deletingStaff, setDeletingStaff] = useState<string | null>(null);
  const [q1SpecText, setQ1SpecText] = useState<Record<number, string>>({});
  const [q9SpecText, setQ9SpecText] = useState<Record<number, string>>({});
  const [q15SpecText, setQ15SpecText] = useState<Record<number, string>>({});
  const [q16SpecText, setQ16SpecText] = useState<Record<number, string>>({});
  const [q17SpecText, setQ17SpecText] = useState<Record<number, string>>({});
  const [q23SpecText, setQ23SpecText] = useState<Record<number, string>>({});
  const [q21SpecText, setQ21SpecText] = useState<Record<number, string>>({});
  const [q22SpecText, setQ22SpecText] = useState<Record<number, string>>({});
  const [q24ReturnSpecText, setQ24ReturnSpecText] = useState<Record<number, string>>({});
  const [q26SpecText, setQ26SpecText] = useState<Record<number, string>>({});
  const [q24OtrosTexts, setQ24OtrosTexts] = useState<string[]>([""]);
  const [q28OtrosTexts, setQ28OtrosTexts] = useState<string[]>([""]);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const syncFromData = useCallback(() => {
    const m = new Map<string, Map<number, string>>();
    for (const row of instanceData.rows) {
      const key = `${row.question_id}:${row.option_id}`;
      const sub = new Map<number, string>();
      for (const r of row.respondents) sub.set(r, row.option_id);
      if (sub.size > 0) m.set(key, sub);
    }
    setResponses(m);
    const ro = instanceData.responseObservations ?? {};
    const spec17: Record<number, string> = {};
    const q17yn = instanceData.questions.find((q) => q.number === "17" && q.type === "yes_no");
    if (q17yn) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q17yn.id}`;
        if (ro[key]) spec17[i] = ro[key];
      }
    }
    setQ17SpecText(spec17);
    const spec15: Record<number, string> = {};
    const q15 = instanceData.questions.find((q) => q.number === "15" && q.type === "yes_no");
    if (q15) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q15.id}`;
        if (ro[key]) spec15[i] = ro[key];
      }
    }
    setQ15SpecText(spec15);
    const spec16: Record<number, string> = {};
    const q16 = instanceData.questions.find((q) => q.number === "16" && q.type === "yes_no");
    if (q16) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q16.id}`;
        if (ro[key]) spec16[i] = ro[key];
      }
    }
    setQ16SpecText(spec16);
    const spec24Ret: Record<number, string> = {};
    const q24ret = instanceData.questions.find((q) => q.number === "24" && q.type === "yes_no");
    if (q24ret) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q24ret.id}`;
        if (ro[key]) spec24Ret[i] = ro[key];
      }
    }
    setQ24ReturnSpecText(spec24Ret);
    const spec1: Record<number, string> = {};
    const q1 = instanceData.questions.find((q) => q.number === "1" && q.type === "yes_no");
    if (q1) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q1.id}`;
        if (ro[key]) spec1[i] = ro[key];
      }
    }
    setQ1SpecText(spec1);
    const spec9: Record<number, string> = {};
    const q9 = instanceData.questions.find((q) => q.number === "9" && q.type === "yes_no");
    if (q9) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q9.id}`;
        if (ro[key]) spec9[i] = ro[key];
      }
    }
    setQ9SpecText(spec9);
    const spec23: Record<number, string> = {};
    const q23 = instanceData.questions.find((q) => q.number === "23" && q.type === "yes_no");
    if (q23) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q23.id}`;
        if (ro[key]) spec23[i] = ro[key];
      }
    }
    setQ23SpecText(spec23);
    const spec21: Record<number, string> = {};
    const q21 = instanceData.questions.find((q) => q.number === "21" && q.type === "yes_no");
    if (q21) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q21.id}`;
        if (ro[key]) spec21[i] = ro[key];
      }
    }
    setQ21SpecText(spec21);
    const spec22: Record<number, string> = {};
    const q22 = instanceData.questions.find((q) => q.number === "22" && q.type === "yes_no");
    if (q22) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q22.id}`;
        if (ro[key]) spec22[i] = ro[key];
      }
    }
    setQ22SpecText(spec22);
    const spec26: Record<number, string> = {};
    const q26YesNo = instanceData.questions.find((q) => q.number === "26" && q.type === "yes_no");
    if (q26YesNo) {
      for (let i = 1; i <= 100; i++) {
        const key = `${i}:${q26YesNo.id}`;
        if (ro[key]) spec26[i] = ro[key];
      }
    }
    setQ26SpecText(spec26);
    const loadOtrosTexts = (q: { id: string } | undefined) =>
      q ? (() => {
        const byIdx = Object.entries(ro)
          .filter(([k]) => k.split(":")[1] === q.id)
          .map(([k, v]) => ({ idx: parseInt(k.split(":")[0], 10), text: v }))
          .filter((x) => !isNaN(x.idx) && x.idx >= 1);
        if (byIdx.length === 0) return [""];
        const maxIdx = Math.max(...byIdx.map((x) => x.idx));
        const arr: string[] = Array.from({ length: maxIdx }, (_, i) => "");
        byIdx.forEach((x) => (arr[x.idx - 1] = x.text));
        return arr;
      })() : [""];
    const q24Mc = instanceData.questions.find((q) => q.number === "24" && q.type === "multiple_choice");
    const q28 = instanceData.questions.find((q) => q.number === "28");
    setQ24OtrosTexts(loadOtrosTexts(q24Mc));
    setQ28OtrosTexts(loadOtrosTexts(q28));
    const max = instanceData.rows.reduce((acc, r) => Math.max(acc, ...(r.respondents.length ? r.respondents : [0])), 0);
    setRespondentCount(
      Math.min(MAX_RESPONDENTS, Math.max(100, max, instanceData.respondentCount || 0))
    );
  }, [instanceData]);

  useEffect(() => syncFromData(), [syncFromData]);

  const toggleCell = (questionId: string, optionId: string, respondentIndex: number, question: SurveyFormQuestion, optionText?: string) => {
    const isObs = question.type === "observation";
    const is11_4 = question.number === "11.4";
    const is12_12 = question.number === "12.12";
    const is13_4 = question.number === "13.4";
    const is14_4 = question.number === "14.4";
    setResponses((prev) => {
      const next = new Map(prev);
      const key = `${questionId}:${optionId}`;
      const sub = new Map(next.get(key) ?? []);
      if (sub.has(respondentIndex)) sub.delete(respondentIndex);
      else {
        if (!isObs) {
          for (const opt of question.options) {
            const k = `${questionId}:${opt.id}`;
            const s = next.get(k);
            if (s) {
              s.delete(respondentIndex);
              if (s.size === 0) next.delete(k); else next.set(k, new Map(s));
            }
          }
        } else if ((is11_4 || is12_12 || is13_4 || is14_4) && optionText && optionText.includes(" — ")) {
          const base = optionText.split(" — ")[0].trim();
          for (const opt of question.options) {
            if (opt.text.startsWith(base + " — ")) {
              const k = `${questionId}:${opt.id}`;
              const s = next.get(k);
              if (s) {
                s.delete(respondentIndex);
                if (s.size === 0) next.delete(k); else next.set(k, new Map(s));
              }
            }
          }
        }
        sub.set(respondentIndex, optionId);
      }
      if (sub.size === 0) next.delete(key); else next.set(key, sub);
      return next;
    });
  };

  const isSelected = (questionId: string, optionId: string, respondentIndex: number) => {
    const sub = responses.get(`${questionId}:${optionId}`);
    return sub?.has(respondentIndex) ?? false;
  };

  const collectResponses = () => {
    const out: { respondent_index: number; question_id: string; option_id: string }[] = [];
    responses.forEach((sub, key) => {
      const [qId, optId] = key.split(":");
      sub.forEach((_, respIdx) => out.push({ respondent_index: respIdx, question_id: qId, option_id: optId }));
    });
    return out;
  };

  const q1Question = instanceData.questions.find((q) => q.number === "1" && q.type === "yes_no");
  const q1NoOptionId = q1Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q3Question = instanceData.questions.find((q) => q.number === "3" && q.type === "yes_no");
  const q3SiOptionId = q3Question?.options?.find((o) => o.text.toUpperCase() === "SI")?.id;
  const q9Question = instanceData.questions.find((q) => q.number === "9" && q.type === "yes_no");
  const q9NoOptionId = q9Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const isMaternitySurvey = instanceData.form_code === "SATISFACCION_MATERNIDAD";
  const q15Question = instanceData.questions.find((q) => q.number === "15" && q.type === "yes_no");
  const q15NoOptionId = q15Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q16Question = instanceData.questions.find((q) => q.number === "16" && q.type === "yes_no");
  const q16NoOptionId = q16Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q17Question = instanceData.questions.find((q) => q.number === "17" && q.type === "yes_no");
  const q17NoOptionId = q17Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q21Question = instanceData.questions.find((q) => q.number === "21" && q.type === "yes_no");
  const q21NoOptionId = q21Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q22Question = instanceData.questions.find((q) => q.number === "22" && q.type === "yes_no");
  const q22SiOptionId = q22Question?.options?.find((o) => o.text.toUpperCase() === "SI")?.id;
  const q22NoOptionId = q22Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q24ReturnQuestion = instanceData.questions.find((q) => q.number === "24" && q.type === "yes_no");
  const q24ReturnNoOptionId = q24ReturnQuestion?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q23Question = instanceData.questions.find((q) => q.number === "23" && q.type === "yes_no");
  const q23NoOptionId = q23Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q24Question = instanceData.questions.find((q) => q.number === "24" && q.type === "multiple_choice");
  const q26Question = instanceData.questions.find((q) => q.number === "26" && q.type === "yes_no");
  const q26NoOptionId = q26Question?.options?.find((o) => o.text.toUpperCase() === "NO")?.id;
  const q28Question = instanceData.questions.find((q) => q.number === "28");
  const collectObservations = (): { respondent_index: number; question_id: string; text: string }[] => {
    const out: { respondent_index: number; question_id: string; text: string }[] = [];
    if (q1Question && q1NoOptionId) {
      const noRespondents = responses.get(`${q1Question.id}:${q1NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q1SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q1Question.id, text: t });
      });
    }
    if (q9Question && q9NoOptionId) {
      const noRespondents = responses.get(`${q9Question.id}:${q9NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q9SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q9Question.id, text: t });
      });
    }
    if (isMaternitySurvey && q15Question && q15NoOptionId) {
      const noRespondents = responses.get(`${q15Question.id}:${q15NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q15SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q15Question.id, text: t });
      });
    }
    if (isMaternitySurvey && q16Question && q16NoOptionId) {
      const noRespondents = responses.get(`${q16Question.id}:${q16NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q16SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q16Question.id, text: t });
      });
    }
    if (q17Question && q17NoOptionId) {
      const noRespondents = responses.get(`${q17Question.id}:${q17NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q17SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q17Question.id, text: t });
      });
    }
    if (q21Question && q21NoOptionId) {
      const noRespondents = responses.get(`${q21Question.id}:${q21NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q21SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q21Question.id, text: t });
      });
    }
    if (q22Question) {
      if (isMaternitySurvey && q22SiOptionId) {
        const siRespondents = responses.get(`${q22Question.id}:${q22SiOptionId}`);
        siRespondents?.forEach((_, respIdx) => {
          const t = q22SpecText[respIdx]?.trim();
          if (t) out.push({ respondent_index: respIdx, question_id: q22Question.id, text: t });
        });
      } else if (!isMaternitySurvey && q22NoOptionId) {
        const noRespondents = responses.get(`${q22Question.id}:${q22NoOptionId}`);
        noRespondents?.forEach((_, respIdx) => {
          const t = q22SpecText[respIdx]?.trim();
          if (t) out.push({ respondent_index: respIdx, question_id: q22Question.id, text: t });
        });
      }
    }
    if (isMaternitySurvey && q24ReturnQuestion && q24ReturnNoOptionId) {
      const noRespondents = responses.get(`${q24ReturnQuestion.id}:${q24ReturnNoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q24ReturnSpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q24ReturnQuestion.id, text: t });
      });
    }
    if (q23Question && q23NoOptionId) {
      const noRespondents = responses.get(`${q23Question.id}:${q23NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q23SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q23Question.id, text: t });
      });
    }
    if (q26Question && q26NoOptionId) {
      const noRespondents = responses.get(`${q26Question.id}:${q26NoOptionId}`);
      noRespondents?.forEach((_, respIdx) => {
        const t = q26SpecText[respIdx]?.trim();
        if (t) out.push({ respondent_index: respIdx, question_id: q26Question.id, text: t });
      });
    }
    if (q24Question && q24Question.type === "multiple_choice") {
      q24OtrosTexts.forEach((t, i) => {
        const trimmed = t.trim();
        if (trimmed) out.push({ respondent_index: i + 1, question_id: q24Question.id, text: trimmed });
      });
    }
    if (q28Question) {
      q28OtrosTexts.forEach((t, i) => {
        const trimmed = t.trim();
        if (trimmed) out.push({ respondent_index: i + 1, question_id: q28Question.id, text: trimmed });
      });
    }
    return out;
  };

  const handleSave = () => onSave({ responses: collectResponses(), observations: collectObservations() });

  const handleTableMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button") || (e.target as HTMLElement).closest("input")) return;
    const el = tableScrollRef.current;
    if (!el) return;
    dragRef.current = { x: e.clientX, y: e.clientY, scrollLeft: el.scrollLeft, scrollTop: el.scrollTop };
    setIsDragging(true);
  };

  const handleTableMouseMove = useCallback((e: MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const el = tableScrollRef.current;
    if (!el) return;
    el.scrollLeft = d.scrollLeft + (d.x - e.clientX);
    el.scrollTop = d.scrollTop + (d.y - e.clientY);
  }, []);

  const handleTableMouseUp = useCallback(() => {
    if (dragRef.current) setIsDragging(false);
    dragRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handleTableMouseMove);
    window.addEventListener("mouseup", handleTableMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleTableMouseMove);
      window.removeEventListener("mouseup", handleTableMouseUp);
    };
  }, [handleTableMouseMove, handleTableMouseUp]);

  const handleTableWheel = (e: React.WheelEvent) => {
    const el = tableScrollRef.current;
    if (!el) return;
    if (e.shiftKey) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    } else {
      el.scrollTop += e.deltaY;
    }
  };

  const questionByNum = new Map(instanceData.questions.map((q) => [q.number, q]));
  const questionById = new Map(instanceData.questions.map((q) => [q.id, q]));

  // Filas a mostrar: incluir fila sintética para preguntas de observación con 0 opciones (para poder añadir)
  // Insertar cada fila sintética en la posición correcta según el orden de preguntas (11.4 justo después de 11.3)
  const rowsByQuestionId = new Map<string, typeof instanceData.rows>();
  for (const row of instanceData.rows) {
    const list = rowsByQuestionId.get(row.question_id) ?? [];
    list.push(row);
    rowsByQuestionId.set(row.question_id, list);
  }
  const displayRowsRaw: typeof instanceData.rows = [];
  const observationAddedForNumber = new Set<string>();
  const staffQuestionRowsAdded = new Set<string>();
  for (const q of instanceData.questions) {
    const qRows = rowsByQuestionId.get(q.id);
    if (qRows && qRows.length > 0) {
      const isStaffObs = (q.number === "11.4" || q.number === "12.12" || q.number === "13.4" || q.number === "14.4") && q.type === "observation";
      if (!isStaffObs || !staffQuestionRowsAdded.has(q.number)) {
        if (isStaffObs) staffQuestionRowsAdded.add(q.number);
        displayRowsRaw.push(...qRows);
      }
      if ((q.number === "11.4" || q.number === "12.12" || q.number === "13.4" || q.number === "14.4") && q.type === "observation" && !observationAddedForNumber.has(q.number)) {
        observationAddedForNumber.add(q.number);
        displayRowsRaw.push({
          question_id: q.id,
          question_number: q.number,
          question_text: q.text,
          option_id: "",
          option_text: q.number === "12.12" ? "Agregar otro servicio" : q.number === "13.4" ? "Agregar otro (personal de apoyo)" : q.number === "14.4" ? "Agregar otro profesional de maternidad" : "Agregar otro miembro del personal",
          weight: 0,
          respondents: [],
        });
      }
      if (q.number === "1" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "1",
          question_text: q.text,
          option_id: "__SPECIFY_1__",
          option_text: "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (q.number === "9" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "9",
          question_text: q.text,
          option_id: "__SPECIFY_9__",
          option_text: "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (isMaternitySurvey && q.number === "15" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "15",
          question_text: q.text,
          option_id: "__SPECIFY_15__",
          option_text: "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (isMaternitySurvey && q.number === "16" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "16",
          question_text: q.text,
          option_id: "__SPECIFY_16__",
          option_text: "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (q.number === "17" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "17",
          question_text: q.text,
          option_id: "__SPECIFY__",
          option_text: "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (q.number === "21" && q.type === "yes_no") {
        const q21NoId = (q.options ?? []).find((o: { text: string }) => o.text.toUpperCase() === "NO")?.id;
        const hasAnyNo = q21NoId && Array.from({ length: Math.min(respondentCount, MAX_RESPONDENTS) }, (_, i) => i + 1).some(
          (idx) => responses.get(`${q.id}:${q21NoId}`)?.has(idx)
        );
        if (hasAnyNo) {
          displayRowsRaw.push({
            question_id: q.id,
            question_number: "21",
            question_text: q.text,
            option_id: "__SPECIFY_21__",
            option_text: "¿Por qué considera que No fue respetada? ¿En qué clínica o momento considera que no fue respetada?",
            weight: 0,
            respondents: [],
          });
        }
      }
      if (q.number === "23" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "23",
          question_text: q.text,
          option_id: "__SPECIFY_23__",
          option_text: "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (isMaternitySurvey && q.number === "24" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "24",
          question_text: q.text,
          option_id: "__SPECIFY_24_RET__",
          option_text: "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (q.number === "22" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "22",
          question_text: q.text,
          option_id: "__SPECIFY_22__",
          option_text: isMaternitySurvey ? "Especificar (si respondió Sí)" : "Especificar (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
      if (q.number === "26" && q.type === "yes_no") {
        displayRowsRaw.push({
          question_id: q.id,
          question_number: "26",
          question_text: q.text,
          option_id: "__SPECIFY_26__",
          option_text: "Especificar por qué (si respondió No)",
          weight: 0,
          respondents: [],
        });
      }
    } else if (q.type === "observation" && (q.options?.length ?? 0) === 0) {
      if (!observationAddedForNumber.has(q.number)) {
        observationAddedForNumber.add(q.number);
        displayRowsRaw.push({
          question_id: q.id,
          question_number: q.number,
          question_text: q.text,
          option_id: "",
          option_text: q.number === "11.4" ? "Agregar miembro del personal" : q.number === "12.12" ? "Agregar otro servicio" : q.number === "13.4" ? "Agregar otro (personal de apoyo)" : q.number === "14.4" ? "Agregar otro profesional de maternidad" : "(añadir observación)",
          weight: 0,
          respondents: [],
        });
      }
    }
  }
  // Orden visual requerido al responder: arriba -> abajo
  const scale4OptionOrder = ["Muy bien", "Bien", "Regular", "Mal"];
  const scale4OrderIndex = (optText?: string) => {
    const t = (optText ?? "").trim().toLowerCase();
    // Tolerante a variaciones del texto (espacios, mayúsculas, etc.)
    if (t.includes("muy") && t.includes("bien")) return 0;
    if (t.includes("regular")) return 2;
    if (t.includes("mal")) return 3;
    if (t === "bien" || t.includes("bien")) return 1;
    return 999;
  };
  // Reordenar preguntas tipo scale_4. Para 11.1-11.3: criterios (Mal, Regular, Bien, Muy bien) se muestran una sola vez.
  const displayRows = (() => {
    const groups: Array<{ qn: string; qid: string; rows: typeof displayRowsRaw }> = [];
    const groupIndex = new Map<string, number>();
    displayRowsRaw.forEach((row) => {
      const key = row.question_id;
      const idx = groupIndex.get(key);
      if (idx == null) {
        groupIndex.set(key, groups.length);
        groups.push({ qn: row.question_number, qid: row.question_id, rows: [row] });
      } else {
        groups[idx].rows.push(row);
      }
    });
    return groups.flatMap((g) => {
      const q = questionById.get(g.qid) ?? questionByNum.get(g.qn);
      if (g.qn === "11.4" || g.qn === "12.12" || g.qn === "13.4" || g.qn === "14.4") {
        const byBase = new Map<string, typeof g.rows>();
        for (const r of g.rows) {
          const parts = r.option_text.split(/\s+[—\-–]\s+/);
          const base = parts.length >= 2 ? parts[0].trim() : r.option_text;
          const list = byBase.get(base) ?? [];
          if (g.qn === "14.4" && !r.option_id && list.length > 0) continue;
          list.push(r);
          byBase.set(base, list);
        }
        return [...byBase.entries()].flatMap(([, rows]) =>
          [...rows].map((r, i) => ({ r, i })).sort((a, b) => {
            const ai = scale4OrderIndex(a.r.option_text);
            const bi = scale4OrderIndex(b.r.option_text);
            return ai === bi ? a.i - b.i : ai - bi;
          }).map(({ r }) => r)
        );
      }
      if (q?.type === "scale_4") {
        return [...g.rows]
          .map((r, i) => ({ r, i }))
          .sort((a, b) => {
            const ai = scale4OrderIndex(a.r.option_text);
            const bi = scale4OrderIndex(b.r.option_text);
            return ai === bi ? a.i - b.i : ai - bi;
          })
          .map(({ r }) => r);
      }
      return g.rows;
    });
  })();

  // Para 11.1-11.3 y 13.1-13.3: vista compacta con criterios una sola vez (Mal, Regular, Bien, Muy bien)
  const isQ11Group = (qn: string) => qn === "11.1" || qn === "11.2" || qn === "11.3";
  const isQ13Group = (qn: string) => qn === "13.1" || qn === "13.2" || qn === "13.3";
  const isCompactGroup = (qn: string) => isQ11Group(qn) || isQ13Group(qn);
  const q11CompactRows = (() => {
    const byQn = new Map<string, typeof displayRowsRaw>();
    for (const row of displayRows) {
      if (!isQ11Group(row.question_number)) continue;
      const list = byQn.get(row.question_number) ?? [];
      list.push(row);
      byQn.set(row.question_number, list);
    }
    return ["11.1", "11.2", "11.3"].flatMap((qn) => {
      const rows = byQn.get(qn) ?? [];
      return rows.length > 0 ? [{ qn, rows, q: questionByNum.get(qn)! }] : [];
    });
  })();
  const q13CompactRows = (() => {
    const byQn = new Map<string, typeof displayRowsRaw>();
    for (const row of displayRows) {
      if (!isQ13Group(row.question_number)) continue;
      const list = byQn.get(row.question_number) ?? [];
      list.push(row);
      byQn.set(row.question_number, list);
    }
    return ["13.1", "13.2", "13.3"].flatMap((qn) => {
      const rows = byQn.get(qn) ?? [];
      return rows.length > 0 ? [{ qn, rows, q: questionByNum.get(qn)! }] : [];
    });
  })();
  const firstCompactIdx = displayRows.findIndex((r) => isCompactGroup(r.question_number));
  const beforeCompact = firstCompactIdx < 0 ? displayRows : displayRows.slice(0, firstCompactIdx);
  const afterCompact = (() => {
    if (firstCompactIdx < 0) return [];
    let lastIdx = -1;
    for (let i = displayRows.length - 1; i >= 0; i--) {
      if (isCompactGroup(displayRows[i].question_number)) {
        lastIdx = i;
        break;
      }
    }
    return lastIdx < 0 ? [] : displayRows.slice(lastIdx + 1);
  })();
  const firstQ11_4Idx = afterCompact.findIndex((r) => r.question_number === "11.4");
  const firstQ13_4Idx = afterCompact.findIndex((r) => r.question_number === "13.4");
  const firstQ14_4Idx = afterCompact.findIndex((r) => r.question_number === "14.4");
  const staffFirstIdx = firstQ11_4Idx >= 0 ? firstQ11_4Idx : (firstQ13_4Idx >= 0 ? firstQ13_4Idx : firstQ14_4Idx);
  let lastQ11_4Idx = -1;
  let lastQ13_4Idx = -1;
  let lastQ14_4Idx = -1;
  for (let i = afterCompact.length - 1; i >= 0; i--) {
    if (afterCompact[i].question_number === "11.4") { lastQ11_4Idx = i; break; }
  }
  for (let i = afterCompact.length - 1; i >= 0; i--) {
    if (afterCompact[i].question_number === "13.4") { lastQ13_4Idx = i; break; }
  }
  for (let i = afterCompact.length - 1; i >= 0; i--) {
    if (afterCompact[i].question_number === "14.4") { lastQ14_4Idx = i; break; }
  }
  const staffLastIdx = lastQ11_4Idx >= 0 ? lastQ11_4Idx : (lastQ13_4Idx >= 0 ? lastQ13_4Idx : lastQ14_4Idx);
  const q11_4Rows = firstQ11_4Idx < 0 ? [] : afterCompact.slice(firstQ11_4Idx, lastQ11_4Idx + 1);
  const q13_4Rows = firstQ13_4Idx < 0 ? [] : afterCompact.slice(firstQ13_4Idx, lastQ13_4Idx + 1);
  const dedupe14_4 = (rows: typeof afterCompact) => {
    const ids = [...new Set(rows.map((r) => r.question_id))];
    return ids.length <= 1 ? rows : rows.filter((r) => r.question_id === ids[0]);
  };
  const q14_4RowsRaw = firstQ14_4Idx < 0 ? [] : afterCompact.slice(firstQ14_4Idx, lastQ14_4Idx + 1);
  const q14_4Rows = dedupe14_4(q14_4RowsRaw);
  const firstQ14_1Idx = afterCompact.findIndex((r) => r.question_number === "14.1");
  const lastQ14_3Idx = (() => { for (let i = afterCompact.length - 1; i >= 0; i--) { if (afterCompact[i].question_number === "14.3") return i; } return -1; })();
  const q14_123Rows = firstQ14_1Idx >= 0 && lastQ14_3Idx >= 0 ? afterCompact.slice(firstQ14_1Idx, lastQ14_3Idx + 1) : [];
  const staffOrServiceRows = displayRows.filter((r) => r.question_number === "11.4" || r.question_number === "12.12" || r.question_number === "13.4" || r.question_number === "14.4");
  const beforeQ11_4 = staffFirstIdx < 0 ? afterCompact : afterCompact.slice(0, staffFirstIdx);
  const afterQ11_4 = staffLastIdx < 0 ? [] : afterCompact.slice(staffLastIdx + 1);
  const idx14_4Start = afterQ11_4.findIndex((r) => r.question_number === "14.4");
  const idx14_4End = idx14_4Start >= 0 ? (() => { let i = idx14_4Start; while (i < afterQ11_4.length && afterQ11_4[i].question_number === "14.4") i++; return i - 1; })() : -1;
  const exclude14_123 = (rows: typeof afterQ11_4) => rows.filter((r) => !["14.1", "14.2", "14.3"].includes(r.question_number));
  const afterQ11_4Before14_4 = exclude14_123(idx14_4Start >= 0 ? afterQ11_4.slice(0, idx14_4Start) : afterQ11_4);
  const q14_4RowsFromAfter = dedupe14_4(idx14_4Start >= 0 ? afterQ11_4.slice(idx14_4Start, idx14_4End + 1) : []);
  const afterQ11_4After14_4 = exclude14_123(idx14_4End >= 0 ? afterQ11_4.slice(idx14_4End + 1) : []);

  const totalRespondents = Math.min(respondentCount, MAX_RESPONDENTS);

  const staffOptionIdsMap = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const row of staffOrServiceRows) {
      if (!row.option_id) continue;
      const parts = row.option_text.split(/\s+[—\-–]\s+/);
      if (parts.length < 2) continue;
      const base = parts[0].trim();
      const list = m.get(base) ?? [];
      list.push(row.option_id);
      m.set(base, list);
    }
    return m;
  }, [staffOrServiceRows]);

  const renderRow = (row: (typeof displayRows)[0], idx: number, isQ11Compact: boolean) => {
    const q = questionById.get(row.question_id) ?? questionByNum.get(row.question_number);
    const isObs = q?.type === "observation";
    const isQ17SpecifyRow = row.option_id === "__SPECIFY__";
    const isQ15SpecifyRow = row.option_id === "__SPECIFY_15__";
    const isQ16SpecifyRow = row.option_id === "__SPECIFY_16__";
    const isQ23SpecifyRow = row.option_id === "__SPECIFY_23__";
    const isQ24ReturnSpecifyRow = row.option_id === "__SPECIFY_24_RET__";
    const isQ24OtrosRow =
      row.question_number === "24" &&
      q?.type === "multiple_choice" &&
      row.option_text?.toUpperCase().includes("OTROS");
    const isQ28OtrosRow = row.question_number === "28" && row.option_text?.toUpperCase().includes("OTRO");
    const isOtrosSpecifyRow = isQ24OtrosRow || isQ28OtrosRow;
    const isQ26SpecifyRow = row.option_id === "__SPECIFY_26__";
    const isQ1SpecifyRow = row.option_id === "__SPECIFY_1__";
    const isQ9SpecifyRow = row.option_id === "__SPECIFY_9__";
    const isQ21SpecifyRow = row.option_id === "__SPECIFY_21__";
    const isQ22SpecifyRow = row.option_id === "__SPECIFY_22__";
    const isSpecifyRow =
      isQ1SpecifyRow ||
      isQ9SpecifyRow ||
      isQ15SpecifyRow ||
      isQ16SpecifyRow ||
      isQ17SpecifyRow ||
      isQ21SpecifyRow ||
      isQ22SpecifyRow ||
      isQ23SpecifyRow ||
      isQ24ReturnSpecifyRow ||
      isQ26SpecifyRow;
    const isSynthetic = !row.option_id;
    const otrosTexts = isQ24OtrosRow ? q24OtrosTexts : isQ28OtrosRow ? q28OtrosTexts : [];
    const otrosTotal = isOtrosSpecifyRow ? otrosTexts.filter((t) => t.trim()).length : 0;
    const total = isSynthetic || isSpecifyRow
      ? 0
      : isOtrosSpecifyRow
        ? otrosTotal
        : (responses.get(`${row.question_id}:${row.option_id}`)?.size ?? 0);
    const pct = totalRespondents > 0 ? Math.round((total / totalRespondents) * 1000) / 10 : 0;
    const allRowsForFirst = isQ11Compact
      ? (isQ13Group(row.question_number) ? q13CompactRows.flatMap((x) => x.rows) : q11CompactRows.flatMap((x) => x.rows))
      : displayRows;
    const rowIdx = allRowsForFirst.findIndex((r) => r === row);
    const prevRow = rowIdx > 0 ? allRowsForFirst[rowIdx - 1] : null;
    const isFirstOfQuestion =
      !prevRow ||
      prevRow.question_number !== row.question_number ||
      prevRow.question_id !== row.question_id;
    const optionLabel = row.option_text;
    const staffParts = row.option_text.split(/\s+[—\-–]\s+/);
    const staffBaseName = staffParts.length >= 2 ? staffParts[0].trim() : "";
    const isStaffOrServiceQ = row.question_number === "11.4" || row.question_number === "12.12" || row.question_number === "13.4" || row.question_number === "14.4";
    const isFirstOfStaffGroup = isStaffOrServiceQ && !isSynthetic && staffBaseName && (!prevRow || prevRow.question_number !== row.question_number || !prevRow.option_text.startsWith(staffBaseName));

    // Pregunta 24/28 Otros: cada espacio como fila separada con su propio cuadro de ponderación
    if (isOtrosSpecifyRow) {
      const setOtrosTexts = isQ24OtrosRow ? setQ24OtrosTexts : setQ28OtrosTexts;
      const filledCount = otrosTexts.filter((t) => t.trim()).length;
      const rowKey = isQ24OtrosRow ? "q24" : "q28";
      return (
        <>
          {otrosTexts.map((text, i) => {
            const slotTotal = text.trim() ? 1 : 0;
            const slotPct = text.trim() && totalRespondents > 0
              ? Math.round((100 / totalRespondents) * 100) / 100
              : 0;
            const slotPond = filledCount > 0 && text.trim()
              ? Math.round((100 / filledCount) * 100) / 100
              : 0;
            return (
              <tr key={`${rowKey}-otros-${i}`} className={(idx + i) % 2 === 0 ? "bg-soft" : "bg-soft-card"}>
                <td className="px-2 py-1.5 border border-stone-200 sticky left-0 bg-inherit z-10">
                  {i === 0 && isFirstOfQuestion && <span className="font-medium text-slate-700">{row.question_number} </span>}
                  {i === 0 && row.question_text && isFirstOfQuestion && (
                    <span className="text-slate-600 text-xs block mt-0.5">{row.question_text}</span>
                  )}
                  <div className={`rounded border border-stone-300 bg-panel px-2 py-1.5 flex items-start gap-2 ${i > 0 || !isFirstOfQuestion ? "mt-1" : ""} ${i > 0 ? "pl-4" : ""}`}>
                    <div className="flex-1 min-w-0">
                      <Q17SpecInput
                        value={text}
                        onChange={(v) =>
                          setOtrosTexts((prev) => {
                            const next = [...prev];
                            next[i] = v;
                            return next;
                          })
                        }
                        respondentIndex={i + 1}
                      />
                    </div>
                    {otrosTexts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setOtrosTexts((prev) => prev.filter((_, j) => j !== i))}
                        className="text-xs text-red-600 hover:text-red-700 hover:underline shrink-0"
                        title="Eliminar este espacio"
                      >
                        Borrar
                      </button>
                    )}
                  </div>
                </td>
                <td className="px-1 py-1.5 border border-stone-200 text-center text-slate-600 bg-amber-50/50">
                  {text.trim() ? `${slotPond}%` : "0%"}
                </td>
                {Array.from({ length: totalRespondents }, (_, j) => (
                  <td key={j} className="p-0 w-[36px] min-w-[36px] border border-stone-200" />
                ))}
                <td className="px-2 py-1.5 border border-stone-200 text-center font-medium bg-amber-50">
                  {slotTotal}
                </td>
                <td className="px-2 py-1.5 border border-stone-200 text-center font-medium bg-amber-50">
                  {totalRespondents > 0 ? `${slotPct}%` : "—"}
                </td>
              </tr>
            );
          })}
          <tr key={`${rowKey}-otros-add`} className={idx % 2 === 0 ? "bg-soft" : "bg-soft-card"}>
            <td className="px-2 py-1.5 border border-stone-200 sticky left-0 bg-inherit z-10 pl-4">
              <button
                type="button"
                onClick={() => setOtrosTexts((p) => [...p, ""])}
                className="text-xs text-sky-600 hover:text-sky-700 hover:underline"
              >
                + Añadir otro espacio
              </button>
            </td>
            <td className="px-1 py-1.5 border border-stone-200 text-center text-slate-600">—</td>
            {Array.from({ length: totalRespondents }, (_, j) => (
              <td key={j} className="p-0 w-[36px] min-w-[36px] border border-stone-200" />
            ))}
            <td className="px-2 py-1.5 border border-stone-200 text-center font-medium bg-amber-50">—</td>
            <td className="px-2 py-1.5 border border-stone-200 text-center font-medium bg-amber-50">—</td>
          </tr>
        </>
      );
    }

    return (
      <tr key={`${row.question_id}-${row.option_id || "syn"}`} className={idx % 2 === 0 ? "bg-soft" : "bg-soft-card"}>
        <td className="px-2 py-1.5 border border-stone-200 sticky left-0 bg-inherit z-10">
          {isFirstOfQuestion && <span className="font-medium text-slate-700">{row.question_number} </span>}
          {row.question_text && isFirstOfQuestion && (
            <span className="text-slate-600 text-xs block mt-0.5">{row.question_text}</span>
          )}
          <span className={!isFirstOfQuestion ? "pl-4" : ""}>{optionLabel}</span>
          {isFirstOfStaffGroup && (() => {
            const optionIds = staffOptionIdsMap.get(staffBaseName) ?? [];
            return optionIds.length > 0 ? (
              <button
                type="button"
                onClick={async () => {
                  if (optionIds.length === 0 || deletingStaff) return;
                  setDeletingStaff(staffBaseName);
                  try {
                    await onRemoveStaff(row.question_id, optionIds);
                  } finally {
                    setDeletingStaff(null);
                  }
                }}
                disabled={!!deletingStaff}
                className="ml-2 text-xs text-red-600 hover:text-red-700 hover:underline disabled:opacity-50"
                title="Eliminar este miembro del personal"
              >
                Eliminar
              </button>
            ) : null;
          })()}
          {isObs && isSynthetic && (
            <div className="mt-1 flex gap-1">
              <input
                type="text"
                value={newObsText[row.question_id] ?? ""}
                onChange={(e) => setNewObsText((p) => ({ ...p, [row.question_id]: e.target.value }))}
                placeholder={row.question_number === "11.4" ? "Ej: Fisioterapia, Recepcionista, Enfermería..." : row.question_number === "12.12" ? "Ej: Nutricionista, Odontología, Psicología..." : row.question_number === "13.4" ? "Ej: Portería, Cafetería, Seguridad..." : row.question_number === "14.4" ? "Ej: Fisioterapeuta, Trabajador social, Terapeuta..." : "Nueva observación"}
                className="rounded border border-stone-300 px-2 py-0.5 text-xs w-48"
              />
              <button
                type="button"
                onClick={async () => {
                  const t = newObsText[row.question_id]?.trim();
                  if (!t) return;
                  await onAddObservation(row.question_id, t);
                  setNewObsText((p) => ({ ...p, [row.question_id]: "" }));
                }}
                className="text-xs text-sky-600 hover:underline"
              >
                + Añadir
              </button>
            </div>
          )}
        </td>
        <td className="px-1 py-1.5 border border-stone-200 text-center text-slate-600">{isSpecifyRow ? "—" : `${row.weight}%`}</td>
        {Array.from({ length: totalRespondents }, (_, i) => {
          const respIdx = i + 1;
          const showQ1Input = isQ1SpecifyRow && q1Question && q1NoOptionId && isSelected(q1Question.id, q1NoOptionId, respIdx);
          const showQ9Input = isQ9SpecifyRow && q9Question && q9NoOptionId && isSelected(q9Question.id, q9NoOptionId, respIdx);
          const showQ17Input =
            isQ17SpecifyRow && q17Question && q17NoOptionId && isSelected(q17Question.id, q17NoOptionId, respIdx);
          const showQ21Input = isQ21SpecifyRow && q21Question && q21NoOptionId && isSelected(q21Question.id, q21NoOptionId, respIdx);
          const showQ15Input =
            isQ15SpecifyRow && q15Question && q15NoOptionId && isSelected(q15Question.id, q15NoOptionId, respIdx);
          const showQ16Input =
            isQ16SpecifyRow && q16Question && q16NoOptionId && isSelected(q16Question.id, q16NoOptionId, respIdx);
          const showQ22Input =
            isQ22SpecifyRow &&
            q22Question &&
            (isMaternitySurvey
              ? !!(q22SiOptionId && isSelected(q22Question.id, q22SiOptionId, respIdx))
              : !!(q22NoOptionId && isSelected(q22Question.id, q22NoOptionId, respIdx)));
          const showQ23Input = isQ23SpecifyRow && q23Question && q23NoOptionId && isSelected(q23Question.id, q23NoOptionId, respIdx);
          const showQ24ReturnInput =
            isQ24ReturnSpecifyRow &&
            q24ReturnQuestion &&
            q24ReturnNoOptionId &&
            isSelected(q24ReturnQuestion.id, q24ReturnNoOptionId, respIdx);
          const showQ26Input = isQ26SpecifyRow && q26Question && q26NoOptionId && isSelected(q26Question.id, q26NoOptionId, respIdx);
          const showSpecInput =
            showQ1Input ||
            showQ9Input ||
            showQ15Input ||
            showQ16Input ||
            showQ17Input ||
            showQ21Input ||
            showQ22Input ||
            showQ23Input ||
            showQ24ReturnInput ||
            showQ26Input;
          return (
            <td
              key={i}
              className={`border border-stone-200 text-center align-middle ${showSpecInput ? "px-1 py-1 min-w-[120px]" : "p-0 w-[36px] min-w-[36px]"}`}
            >
              {isQ1SpecifyRow ? (
                showQ1Input ? (
                  <Q17SpecInput
                    key={`q1-spec-${respIdx}`}
                    value={q1SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ1SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ9SpecifyRow ? (
                showQ9Input ? (
                  <Q17SpecInput
                    key={`q9-spec-${respIdx}`}
                    value={q9SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ9SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ15SpecifyRow ? (
                showQ15Input ? (
                  <Q17SpecInput
                    key={`q15-spec-${respIdx}`}
                    value={q15SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ15SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                    placeholder="Especificar por qué no..."
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ16SpecifyRow ? (
                showQ16Input ? (
                  <Q17SpecInput
                    key={`q16-spec-${respIdx}`}
                    value={q16SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ16SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                    placeholder="Especificar por qué no..."
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ17SpecifyRow ? (
                showQ17Input ? (
                  <Q17SpecInput
                    key={`q17-spec-${respIdx}`}
                    value={q17SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ17SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                    placeholder="Especificar (respondió No)..."
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ21SpecifyRow ? (
                showQ21Input ? (
                  <Q17SpecInput
                    key={`q21-spec-${respIdx}`}
                    value={q21SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ21SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ22SpecifyRow ? (
                showQ22Input ? (
                  <Q17SpecInput
                    key={`q22-spec-${respIdx}`}
                    value={q22SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ22SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                    placeholder={isMaternitySurvey ? "Especificar (respondió Sí)..." : "Especificar (respondió No)..."}
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ23SpecifyRow ? (
                showQ23Input ? (
                  <Q17SpecInput
                    key={`q23-spec-${respIdx}`}
                    value={q23SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ23SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ24ReturnSpecifyRow ? (
                showQ24ReturnInput ? (
                  <Q17SpecInput
                    key={`q24-ret-spec-${respIdx}`}
                    value={q24ReturnSpecText[respIdx] ?? ""}
                    onChange={(v) => setQ24ReturnSpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                    placeholder="Especificar por qué no..."
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isQ26SpecifyRow ? (
                showQ26Input ? (
                  <Q17SpecInput
                    key={`q26-spec-${respIdx}`}
                    value={q26SpecText[respIdx] ?? ""}
                    onChange={(v) => setQ26SpecText((p) => ({ ...p, [respIdx]: v }))}
                    respondentIndex={respIdx}
                    placeholder="Especificar por qué no..."
                  />
                ) : (
                  <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
                )
              ) : isSynthetic ? (
                <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
              ) : row.question_number === "3.1" && (!q3Question || !q3SiOptionId || !isSelected(q3Question.id, q3SiOptionId, respIdx)) ? (
                <span className="block w-full h-[36px] min-w-[36px] min-h-[36px]" />
              ) : (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => q && toggleCell(row.question_id, row.option_id, respIdx, q, row.option_text)}
                  className={`w-full h-[36px] min-w-[36px] min-h-[36px] flex items-center justify-center text-xs font-mono transition-colors border-0 outline-none focus:ring-0 cursor-pointer ${
                    isSelected(row.question_id, row.option_id, respIdx)
                      ? "bg-slate-800 text-white"
                      : "hover:bg-slate-100 text-slate-400"
                  }`}
                >
                  {isSelected(row.question_id, row.option_id, respIdx) ? "1" : ""}
                </button>
              )}
            </td>
          );
        })}
        <td className="px-2 py-1.5 border border-stone-200 text-center font-medium bg-amber-50">{isSpecifyRow ? "—" : total}</td>
        <td className="px-2 py-1.5 border border-stone-200 text-center font-medium bg-amber-50">{isSpecifyRow ? "—" : (totalRespondents > 0 ? `${pct}%` : "—")}</td>
      </tr>
    );
  };

  const reduceRows = (rows: typeof instanceData.rows) =>
    rows.reduce((acc, row) => {
      const qRow = questionById.get(row.question_id);
      const isQ24Otros =
        row.question_number === "24" &&
        qRow?.type === "multiple_choice" &&
        row.option_text?.toUpperCase().includes("OTROS");
      const isQ28Otros = row.question_number === "28" && row.option_text?.toUpperCase().includes("OTRO");
      const total = isQ24Otros
        ? q24OtrosTexts.filter((t) => t.trim()).length
        : isQ28Otros
          ? q28OtrosTexts.filter((t) => t.trim()).length
          : (responses.get(`${row.question_id}:${row.option_id}`)?.size ?? 0);
      const pct = totalRespondents > 0 ? Math.round((total / totalRespondents) * 1000) / 10 : 0;
      const displayName = (row.question_text || row.question_number || "").trim() || row.question_number;
      const existing = acc.find((x) => x.questionNumber === row.question_number);
      if (!existing) acc.push({ name: displayName, questionNumber: row.question_number, [row.option_text]: pct });
      else existing[row.option_text] = pct;
      return acc;
    }, [] as { name: string; questionNumber: string; [k: string]: number | string }[]);

  const scaleChartData = reduceRows(
    instanceData.rows.filter((r) => questionById.get(r.question_id)?.type === "scale_4")
  );
  const yesNoChartData = reduceRows(
    instanceData.rows.filter((r) => questionById.get(r.question_id)?.type === "yes_no")
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h3 className="font-semibold text-slate-800">
          {instanceData.evaluation_date}
          {instanceData.care_level_id && ` · ${instanceData.care_level_name ?? "Centro"}`}
          {instanceData.evaluator_label ? ` · ${instanceData.evaluator_label}` : ""}
        </h3>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-600">Encuestados:</span>
            <input
              type="number"
              min={1}
              max={MAX_RESPONDENTS}
              value={respondentCount}
              onChange={(e) => setRespondentCount(Math.min(MAX_RESPONDENTS, Math.max(1, parseInt(e.target.value, 10) || 1)))}
              className="w-16 rounded border border-stone-300 px-2 py-1 text-sm"
            />
          </label>
          <button type="button" onClick={handleSave} className="btn btn-primary text-sm" disabled={saving}>
            {saving ? <LoadingSpinner size="sm" text="Guardando..." /> : "Guardar"}
          </button>
        </div>
      </div>

      <div
        ref={tableScrollRef}
        className={`overflow-auto -mx-2 max-h-[70vh] select-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
        style={{ minHeight: 200 }}
        onMouseDown={handleTableMouseDown}
        onWheel={handleTableWheel}
      >
        <table className="w-full border-collapse text-sm" style={{ minWidth: 800 }}>
          <thead>
            <tr>
              <th className="bg-sky-100 text-sky-900 font-semibold px-2 py-2 text-left border border-stone-200 sticky left-0 z-10 min-w-[200px]">Pregunta / Opción</th>
              <th className="bg-sky-50 text-sky-800 font-medium px-1 py-2 text-center border border-stone-200 min-w-[40px]">Pond.</th>
              {Array.from({ length: totalRespondents }, (_, i) => (
                <th key={i} className="bg-sky-50 text-sky-800 font-medium px-1 py-2 text-center border border-stone-200 min-w-[36px] w-[36px]">{i + 1}</th>
              ))}
              <th className="bg-amber-100 text-amber-900 font-semibold px-2 py-2 text-center border border-stone-200 min-w-[50px]">Total</th>
              <th className="bg-amber-100 text-amber-900 font-semibold px-2 py-2 text-center border border-stone-200 min-w-[70px]">%</th>
            </tr>
          </thead>
          <tbody>
            {beforeCompact.map((row, idx) => renderRow(row, idx, false))}
            {q11CompactRows.length > 0 && (
              <>
                {q11CompactRows.flatMap(({ rows }) =>
                  rows.map((row, i) => renderRow(row, i, true))
                )}
              </>
            )}
            {q13CompactRows.length > 0 && (
              <>
                {q13CompactRows.flatMap(({ rows }) =>
                  rows.map((row, i) => renderRow(row, i, true))
                )}
              </>
            )}
            {q13_4Rows.length > 0 && (
              <>
                {q13_4Rows.map((row, i) => renderRow(row, i, false))}
              </>
            )}
            {q14_123Rows.length > 0 && (
              <>
                {q14_123Rows.map((row, i) => renderRow(row, i, false))}
              </>
            )}
            {q14_4Rows.length > 0 && (
              <>
                {q14_4Rows.map((row, i) => renderRow(row, i, false))}
              </>
            )}
            {beforeQ11_4.map((row, idx) => renderRow(row, idx, false))}
            {q11_4Rows.length > 0 && (
              <>
                {q11_4Rows.map((row, i) => renderRow(row, i, false))}
              </>
            )}
            {afterQ11_4Before14_4.map((row, idx) => renderRow(row, idx, false))}
            {afterQ11_4After14_4.map((row, idx) => renderRow(row, idx, false))}
          </tbody>
        </table>
      </div>

      {(scaleChartData.length > 0 || yesNoChartData.length > 0) && (
        <div className="mt-6 space-y-8">
          {scaleChartData.map((item) => (
            <div key={(item as { questionNumber?: string }).questionNumber ?? item.name}>
              <p className="text-sm font-medium text-slate-700 mb-2">{(item as { name: string }).name}</p>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[item]} margin={{ top: 8, right: 8, left: 8, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} hide />
                    <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} />
                    <Tooltip content={<SurveyChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} iconSize={10} />
                    <Bar dataKey="Mal" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Regular" stackId="a" fill="#eab308" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Bien" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Muy bien" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
          {yesNoChartData.map((item) => (
            <div key={(item as { questionNumber?: string }).questionNumber ?? item.name}>
              <p className="text-sm font-medium text-slate-700 mb-2">{(item as { name: string }).name}</p>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[item]} margin={{ top: 8, right: 8, left: 8, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} hide />
                    <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} />
                    <Tooltip content={<SurveyChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} iconSize={10} />
                    <Bar dataKey="SI" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="NO" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

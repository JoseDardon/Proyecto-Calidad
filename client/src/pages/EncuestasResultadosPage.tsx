import { useEffect, useState, useMemo, useCallback } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  listSurveyForms,
  listSurveyInstances,
  getSurveyInstance,
  deleteSurveyInstance,
  listCareLevels,
  type SurveyForm,
  type SurveyInstance,
  type CareLevel,
} from "../lib/api";
import { LoadingSpinner } from "../components/LoadingSpinner";
import { SurveyResultsCard, SurveyComparisonCard } from "../components/SurveyResultsDisplay";

function instanceKey(i: SurveyInstance) {
  return i.id;
}

export function EncuestasResultadosPage() {
  const [forms, setForms] = useState<SurveyForm[]>([]);
  const [careLevels, setCareLevels] = useState<CareLevel[]>([]);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [instances, setInstances] = useState<SurveyInstance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  type SlotState = {
    instance: SurveyInstance | null;
    instanceData: Awaited<ReturnType<typeof getSurveyInstance>> | null;
    loading: boolean;
  };
  const [slots, setSlots] = useState<SlotState[]>([
    { instance: null, instanceData: null, loading: false },
    { instance: null, instanceData: null, loading: false },
  ]);

  useEffect(() => {
    listSurveyForms().then((r) => {
      setForms(r.items);
      if (r.items.length > 0 && !selectedFormId) setSelectedFormId(r.items[0].id);
    }).catch(() => {});
    listCareLevels().then((r) => setCareLevels(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedFormId) {
      setInstances([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    listSurveyInstances({ form_id: selectedFormId, from, to: to || undefined })
      .then((r) => setInstances(r.items))
      .catch((e) => setError(e instanceof Error ? e.message : "Error"))
      .finally(() => setLoading(false));
  }, [selectedFormId, from, to]);

  const slotsKeys = useMemo(
    () => slots.map((s) => (s.instance ? instanceKey(s.instance) : "")).join("|"),
    [slots]
  );

  useEffect(() => {
    slots.forEach((slot, i) => {
      if (!slot.instance) {
        setSlots((prev) => {
          const next = [...prev];
          if (next[i].instanceData !== null) {
            next[i] = { ...next[i], instanceData: null, loading: false };
          }
          return next;
        });
        return;
      }
      const inst = slot.instance;
      setSlots((prev) => {
        const next = [...prev];
        next[i] = { ...next[i], loading: true };
        return next;
      });
      getSurveyInstance(inst.id)
        .then((data) => {
          setSlots((prev) => {
            const next = [...prev];
            if (next[i]?.instance && next[i].instance!.id === inst.id) {
              next[i] = { ...next[i], instanceData: data, loading: false };
            }
            return next;
          });
        })
        .catch(() => {
          setSlots((prev) => {
            const next = [...prev];
            if (next[i]?.instance?.id === inst.id) {
              next[i] = { ...next[i], instanceData: null, loading: false };
            }
            return next;
          });
        });
    });
  }, [slotsKeys]);

  const handleDragStart = (e: React.DragEvent, instance: SurveyInstance) => {
    e.dataTransfer.setData("surveyInstance", JSON.stringify(instance));
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (e: React.DragEvent, slotIdx: number) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("surveyInstance");
    if (!raw) return;
    try {
      const instance = JSON.parse(raw) as SurveyInstance;
      setSlots((prev) => {
        const next = [...prev];
        next[slotIdx] = { ...next[slotIdx], instance };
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
      next[slotIdx] = { instance: null, instanceData: null, loading: false };
      return next;
    });
  };

  const addSlot = () => {
    setSlots((prev) => [...prev, { instance: null, instanceData: null, loading: false }]);
  };

  const removeSlot = (slotIdx: number) => {
    if (slots.length <= 2) return;
    setSlots((prev) => prev.filter((_, i) => i !== slotIdx));
  };

  const handleDeleteInstance = async (inst: SurveyInstance) => {
    const who = inst.evaluator_label ? ` · ${inst.evaluator_label}` : "";
    if (!confirm(`¿Borrar la encuesta del ${inst.evaluation_date} (${inst.care_level_name})${who}?`)) return;
    try {
      await deleteSurveyInstance(inst.id);
      setInstances((prev) => prev.filter((i) => i.id !== inst.id));
      setSlots((prev) =>
        prev.map((s) => (s.instance?.id === inst.id ? { instance: null, instanceData: null, loading: false } : s))
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : "Error al borrar");
    }
  };

  const slot1 = slots[0];
  const slot2 = slots[1];
  const canCompare = slot1?.instanceData && slot2?.instanceData;

  return (
    <div className="grid gap-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Resultados de encuestas</h1>
      </motion.div>

      <div className="flex flex-wrap gap-2">
        <Link to="/encuestas" className="btn btn-secondary text-sm">
          ← Crear o editar encuestas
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

      {/* Filtros */}
      <motion.div className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs text-slate-600 mb-1">Formulario</label>
            <select
              value={selectedFormId ?? ""}
              onChange={(e) => {
                setSelectedFormId(e.target.value || null);
              }}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm min-w-[180px]"
            >
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Desde</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Hasta</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </motion.div>

      {/* Encuestas guardadas */}
      <motion.div className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h3 className="font-semibold text-slate-800 mb-3">Encuestas guardadas</h3>
        <p className="text-xs text-slate-500 mb-3">
          Arrastra con el mouse una encuesta a uno de los espacios de abajo para ver resultados y gráficas.
        </p>
        {loading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner size="sm" text="Cargando..." />
          </div>
        ) : instances.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No hay encuestas guardadas en el rango seleccionado.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 max-h-[180px] overflow-y-auto">
            {instances.map((inst) => {
              const isQualified = (inst.respondentCount ?? 0) > 0;
              return (
                <motion.div
                  key={inst.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, inst)}
                  className="flex flex-col items-center justify-center min-w-[110px] p-2 rounded-lg border-2 text-center transition-colors border-stone-200 bg-soft-card hover:bg-sky-50/70 hover:border-sky-300 cursor-grab active:cursor-grabbing"
                >
                  <span className="text-xs font-semibold text-slate-800">{inst.evaluation_date}</span>
                  <span className="text-[10px] text-slate-500 truncate max-w-full" title={inst.care_level_name}>
                    {inst.care_level_name}
                  </span>
                  {inst.evaluator_label ? (
                    <span className="text-[10px] text-sky-700 font-medium truncate max-w-full" title={inst.evaluator_label}>
                      {inst.evaluator_label}
                    </span>
                  ) : null}
                  <span className={`text-xs font-bold mt-0.5 ${isQualified ? "text-sky-600" : "text-slate-400"}`}>
                    {isQualified ? `${inst.respondentCount ?? 0} enc.` : "Sin respuestas"}
                  </span>
                  <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                    {!isQualified && (
                      <Link
                        to={`/encuestas?instance=${inst.id}`}
                        className="text-[10px] text-sky-600 hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Editar
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteInstance(inst);
                      }}
                      className="text-[10px] text-red-600 hover:underline"
                      title="Borrar encuesta"
                    >
                      Borrar
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.div>

      {/* Añadir espacio */}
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

      {/* Espacios con resultados */}
      <div
        className="grid gap-4 items-start"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))" }}
      >
        {slots.map((slot, idx) => (
          <SurveyResultSlot
            key={idx}
            slotNumber={idx + 1}
            instance={slot.instance}
            instanceData={slot.instanceData}
            loading={slot.loading}
            canRemove={slots.length > 2}
            onDrop={(e) => handleDrop(e, idx)}
            onDragOver={handleDragOver}
            onClear={() => clearSlot(idx)}
            onRemove={() => removeSlot(idx)}
          />
        ))}
      </div>

      {/* Comparación cuando hay 2 encuestas */}
      {canCompare && slot1 && slot2 && (
        <motion.div
          className="card"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h3 className="font-semibold text-slate-800 mb-4">Comparar encuestas</h3>
          <SurveyComparisonCard instanceData={slot1.instanceData!} compareInstanceData={slot2.instanceData!} />
        </motion.div>
      )}
    </div>
  );
}

function SurveyResultSlot({
  slotNumber,
  instance,
  instanceData,
  loading,
  canRemove,
  onDrop,
  onDragOver,
  onClear,
  onRemove,
}: {
  slotNumber: number;
  instance: SurveyInstance | null;
  instanceData: Awaited<ReturnType<typeof getSurveyInstance>> | null;
  loading: boolean;
  canRemove: boolean;
  onDrop: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onClear: () => void;
  onRemove: () => void;
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const isEmpty = !instance;

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      setIsDragOver(false);
      onDrop(e);
    },
    [onDrop]
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setIsDragOver(true);
      onDragOver(e);
    },
    [onDragOver]
  );

  const handleDragLeave = useCallback(() => setIsDragOver(false), []);

  return (
    <motion.div
      layout
      className={`card flex flex-col overflow-hidden ${isEmpty ? "min-h-[100px]" : "min-h-[380px]"} ${isDragOver ? "ring-2 ring-sky-400 ring-offset-2 bg-sky-50/50" : ""}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { type: "spring", stiffness: 300, damping: 30 } }}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      <div className="flex items-center justify-between gap-2 mb-2 flex-shrink-0">
        <h3 className="font-semibold text-slate-800 text-sm">Espacio {slotNumber}</h3>
        <div className="flex items-center gap-2">
          {instance && (
            <button
              type="button"
              onClick={onClear}
              className="text-xs text-slate-500 hover:text-sky-600"
              title="Quitar encuesta de este espacio"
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

      {!instance ? (
        <div
          className="flex-1 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-200 bg-soft-card text-slate-500 text-sm py-6 px-4"
        >
          <p className="mb-0.5">Arrastra una encuesta aquí con el mouse</p>
        </div>
      ) : loading ? (
        <div className="flex-1 flex justify-center items-center py-12">
          <LoadingSpinner size="md" text="Cargando..." />
        </div>
      ) : instanceData ? (
        <div className="flex-1 overflow-auto">
          <SurveyResultsCard instanceData={instanceData} compact />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center py-8 text-slate-500 text-sm">
          No se pudo cargar la encuesta.
        </div>
      )}
    </motion.div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  listScheduledAudits,
  listCareLevels,
  createScheduledAudit,
  updateScheduledAudit,
  deleteScheduledAudit,
  type ScheduledAudit,
  type CareLevel,
} from "../lib/api";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/** Fecha local YYYY-MM-DD */
function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function monthBounds(y: number, monthIndex: number): { from: string; to: string; daysInMonth: number } {
  const daysInMonth = new Date(y, monthIndex + 1, 0).getDate();
  const from = `${y}-${pad2(monthIndex + 1)}-01`;
  const to = `${y}-${pad2(monthIndex + 1)}-${pad2(daysInMonth)}`;
  return { from, to, daysInMonth };
}

/** Lunes = 0 … Domingo = 6 */
function mondayIndex(d: Date): number {
  const wd = d.getDay();
  return wd === 0 ? 6 : wd - 1;
}

function typeLabel(t: ScheduledAudit["type"]) {
  if (t === "visita") return "Visita programada";
  if (t === "medicion") return "Medición";
  if (t === "seguimiento") return "Seguimiento";
  if (t === "auditoria") return "Auditoría";
  if (t === "supervision") return "Supervisión";
  return t;
}

export function ProgramacionPage() {
  const today = useMemo(() => new Date(), []);
  const todayYmd = useMemo(() => toYmd(today), [today]);

  const [cursor, setCursor] = useState(() => ({
    y: today.getFullYear(),
    m: today.getMonth(),
  }));

  const [items, setItems] = useState<ScheduledAudit[]>([]);
  const [careLevels, setCareLevels] = useState<CareLevel[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedYmd, setSelectedYmd] = useState<string | null>(todayYmd);

  const [newTitle, setNewTitle] = useState("");
  const [newCareLevelId, setNewCareLevelId] = useState<string | null>(null);
  const [newTime, setNewTime] = useState("09:00");
  const [newType, setNewType] = useState<ScheduledAudit["type"]>("visita");

  const { from, to, daysInMonth } = monthBounds(cursor.y, cursor.m);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [audits, care] = await Promise.all([
        listScheduledAudits({ from, to }),
        listCareLevels(),
      ]);
      setItems(audits.items);
      setCareLevels(care.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const byDay = useMemo(() => {
    const map = new Map<string, ScheduledAudit[]>();
    for (const a of items) {
      const d = new Date(a.scheduled_at);
      const key = toYmd(d);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    }
    for (const [, list] of map) {
      list.sort((x, y) => new Date(x.scheduled_at).getTime() - new Date(y.scheduled_at).getTime());
    }
    return map;
  }, [items]);

  const calendarCells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const pad = mondayIndex(first);
    const cells: ({ day: number } | { empty: true })[] = [];
    for (let i = 0; i < pad; i++) cells.push({ empty: true });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d });
    while (cells.length % 7 !== 0) cells.push({ empty: true });
    return cells;
  }, [cursor.y, cursor.m, daysInMonth]);

  const monthTitle = new Date(cursor.y, cursor.m, 1).toLocaleDateString("es", {
    month: "long",
    year: "numeric",
  });

  const careLevelName = (id: string | null) =>
    id ? careLevels.find((c) => c.id === id)?.name ?? id : "—";

  const selectedList = selectedYmd ? byDay.get(selectedYmd) ?? [] : [];

  function goPrevMonth() {
    setCursor((c) => {
      let { y, m } = c;
      m -= 1;
      if (m < 0) {
        m = 11;
        y -= 1;
      }
      return { y, m };
    });
  }

  function goNextMonth() {
    setCursor((c) => {
      let { y, m } = c;
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
      return { y, m };
    });
  }

  async function handleAdd() {
    if (!selectedYmd || !newTitle.trim()) return;
    setError(null);
    try {
      const local = new Date(`${selectedYmd}T${newTime}:00`);
      if (isNaN(local.getTime())) throw new Error("Hora inválida");
      await createScheduledAudit({
        title: newTitle.trim(),
        care_level_id: newCareLevelId,
        scheduled_at: local.toISOString(),
        type: newType,
      });
      setNewTitle("");
      setNewCareLevelId(null);
      setNewType("visita");
      setNewTime("09:00");
      await refresh();
      window.dispatchEvent(new CustomEvent("refresh-dashboard"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
  }

  const yearOptions = useMemo(() => {
    const y = today.getFullYear();
    return Array.from({ length: 11 }, (_, i) => y - 5 + i);
  }, [today]);

  return (
    <div className="grid gap-4 max-w-6xl">
      <div>
        <h1 style={{ margin: 0, fontSize: 22 }}>Calendario de visitas y actividades</h1>
      </div>

      {error ? (
        <div className="card border-red-200 bg-red-50 text-red-800">
          <b>Error</b>: {error}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-secondary text-sm py-1.5 px-2.5" onClick={goPrevMonth}>
                ← Mes
              </button>
              <button type="button" className="btn btn-secondary text-sm py-1.5 px-2.5" onClick={goNextMonth}>
                Mes →
              </button>
              <span className="font-semibold text-slate-800 capitalize px-1">{monthTitle}</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm text-slate-600">
                Año
                <select
                  className="ml-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
                  value={cursor.y}
                  onChange={(e) => setCursor((c) => ({ ...c, y: Number(e.target.value) }))}
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-600">
                Mes
                <select
                  className="ml-1 rounded-md border border-slate-300 px-2 py-1 text-sm capitalize"
                  value={cursor.m}
                  onChange={(e) => setCursor((c) => ({ ...c, m: Number(e.target.value) }))}
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i}>
                      {new Date(2000, i, 1).toLocaleDateString("es", { month: "long" })}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="p-2 sm:p-3">
            {loading ? (
              <p className="muted text-center py-8">Cargando…</p>
            ) : (
              <>
                <div className="grid grid-cols-7 gap-0.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">
                  {WEEKDAYS.map((w) => (
                    <div key={w} className="py-1">
                      {w}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-0.5">
                  {calendarCells.map((cell, idx) => {
                    if ("empty" in cell) {
                      return <div key={`e-${idx}`} className="min-h-[2.75rem] sm:min-h-[3.25rem]" />;
                    }
                    const ymd = `${cursor.y}-${pad2(cursor.m + 1)}-${pad2(cell.day)}`;
                    const n = byDay.get(ymd)?.length ?? 0;
                    const isSel = selectedYmd === ymd;
                    const isToday = ymd === todayYmd;
                    return (
                      <button
                        key={ymd}
                        type="button"
                        onClick={() => {
                          setSelectedYmd(ymd);
                          setNewTime("09:00");
                        }}
                        className={`min-h-[2.75rem] sm:min-h-[3.25rem] rounded-lg border text-sm flex flex-col items-center justify-center gap-0.5 transition-colors ${
                          isSel
                            ? "border-sky-600 bg-sky-100 text-sky-900 font-semibold ring-1 ring-sky-500"
                            : isToday
                              ? "border-amber-400 bg-amber-50/90 text-slate-800 hover:bg-amber-100"
                              : "border-slate-200 bg-panel hover:bg-slate-50 text-slate-800"
                        }`}
                      >
                        <span>{cell.day}</span>
                        {n > 0 ? (
                          <span className="text-[10px] leading-none px-1.5 py-0.5 rounded-full bg-sky-600 text-white font-medium">
                            {n}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="card flex flex-col gap-3 min-h-[280px]">
          <h2 className="font-semibold text-slate-800 text-base m-0">
            {selectedYmd
              ? new Date(selectedYmd + "T12:00:00").toLocaleDateString("es", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })
              : "Seleccione un día"}
          </h2>

          {selectedYmd ? (
            <>
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {selectedList.length === 0 ? (
                  <p className="text-sm text-slate-500">No hay notas ni visitas este día. Añada una abajo.</p>
                ) : (
                  selectedList.map((a) => {
                    const done = a.status === "realizada";
                    return (
                      <div
                        key={a.id}
                        className={`rounded-lg border p-2.5 text-sm ${
                          done ? "border-emerald-200 bg-emerald-50/80" : "border-slate-200 bg-panel"
                        }`}
                      >
                        <div className="font-medium text-slate-800 whitespace-pre-wrap">{a.title}</div>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                          <span>{typeLabel(a.type)}</span>
                          <span>·</span>
                          <span>{careLevelName(a.care_level_id)}</span>
                          <span>·</span>
                          <span>
                            {new Date(a.scheduled_at).toLocaleTimeString("es", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {done ? <span className="text-emerald-700 font-medium">· Completada</span> : null}
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2">
                          {a.status === "programada" && (
                            <button
                              type="button"
                              className="btn btn-secondary text-xs py-1 px-2"
                              onClick={async () => {
                                try {
                                  await updateScheduledAudit(a.id, { status: "realizada" });
                                  await refresh();
                                  window.dispatchEvent(new CustomEvent("refresh-dashboard"));
                                } catch (e) {
                                  setError(e instanceof Error ? e.message : "Error");
                                }
                              }}
                            >
                              Marcar realizada
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger text-xs py-1 px-2"
                            onClick={async () => {
                              if (!confirm("¿Eliminar esta entrada?")) return;
                              try {
                                await deleteScheduledAudit(a.id);
                                await refresh();
                                window.dispatchEvent(new CustomEvent("refresh-dashboard"));
                              } catch (e) {
                                setError(e instanceof Error ? e.message : "Error");
                              }
                            }}
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-2">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Nueva nota o visita</p>
                <label className="block">
                  <span className="text-sm text-slate-600">Texto (nota o detalle de la visita)</span>
                  <textarea
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    rows={3}
                    placeholder="Ej: Visita de calidad al centro de salud…"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-sm">
                    <span className="text-slate-600">Hora</span>
                    <input
                      type="time"
                      value={newTime}
                      onChange={(e) => setNewTime(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="text-slate-600">Tipo</span>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value as ScheduledAudit["type"])}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      <option value="visita">Visita programada</option>
                      <option value="medicion">Medición</option>
                      <option value="seguimiento">Seguimiento</option>
                    </select>
                  </label>
                </div>
                <label className="block text-sm">
                  <span className="text-slate-600">Nivel de atención (opcional)</span>
                  <select
                    value={newCareLevelId ?? ""}
                    onChange={(e) => setNewCareLevelId(e.target.value || null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  >
                    <option value="">Por definir</option>
                    {careLevels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-primary w-full"
                  onClick={handleAdd}
                  disabled={!newTitle.trim()}
                >
                  Guardar en el calendario
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Pulse un día en el calendario para añadir o revisar entradas.</p>
          )}
        </div>
      </div>

      <div className="card">
        <p className="text-sm text-slate-600 m-0">
          <strong>Resumen del mes:</strong> {items.filter((a) => a.status === "programada").length} pendientes,{" "}
          {items.filter((a) => a.status === "realizada").length} completadas en{" "}
          {new Date(cursor.y, cursor.m, 1).toLocaleDateString("es", { month: "long", year: "numeric" })}.
        </p>
      </div>
    </div>
  );
}

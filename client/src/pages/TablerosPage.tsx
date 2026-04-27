import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  listIndicators,
  listIndicatorReadings,
  listCareLevels,
  INDICATOR_CATEGORIES,
  type Indicator,
  type CareLevel,
} from "../lib/api";

const CATEGORY_LABELS: Record<string, string> = {
  infecciones_respiratorias: "Infecciones respiratorias",
  dengue: "Dengue",
  inmunizacion: "Inmunizaciones",
  satisfaccion: "Satisfacción",
  otro: "Otros",
};

const CATEGORY_SHORT: Record<string, string> = {
  infecciones_respiratorias: "Infecciones",
  dengue: "Dengue",
  inmunizacion: "Inmunizaciones",
  satisfaccion: "Satisfacción",
  otro: "Otros",
};

export function TablerosPage() {
  const [category, setCategory] = useState<string | null>(null);
  const [careLevelId, setCareLevelId] = useState<string | null>(null);
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  const [careLevels, setCareLevels] = useState<CareLevel[]>([]);
  const [readings, setReadings] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [indRes, careRes] = await Promise.all([
          listIndicators(category ? { category } : undefined),
          listCareLevels(),
        ]);
        let ind = indRes.items;
        if (careLevelId) {
          ind = ind.filter((i) => i.care_level_id === careLevelId || !i.care_level_id);
        }
        if (!alive) return;
        setIndicators(ind);
        setCareLevels(careRes.items);

        const withReadings: Record<string, number> = {};
        await Promise.all(
          ind.map(async (i) => {
            const r = await listIndicatorReadings(i.id, 1);
            if (r.items[0] && alive) withReadings[i.id] = r.items[0].value;
          })
        );
        if (alive) setReadings(withReadings);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Error");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [category, careLevelId]);

  const satisfaccionIndicators = useMemo(
    () => indicators.filter((i) => i.category === "satisfaccion"),
    [indicators]
  );
  const showTermometro = category === "satisfaccion" && satisfaccionIndicators.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
        <h1 className="text-2xl font-semibold text-slate-800">Tableros temáticos</h1>
      </motion.div>

      <motion.div
        className="card"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
      >
        <p className="mb-3 text-sm font-medium text-slate-600">Seleccionar categoría</p>
        <div className="btn-group flex flex-wrap gap-2">
          <motion.button
            type="button"
            className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
              category === null ? "bg-sky-500 text-white shadow-sm" : "bg-soft text-slate-600 hover:bg-soft-card"
            }`}
            onClick={() => setCategory(null)}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            Todas
          </motion.button>
          {INDICATOR_CATEGORIES.map((c) => (
            <motion.button
              key={c}
              type="button"
              className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                category === c ? "bg-sky-500 text-white shadow-sm" : "bg-soft text-slate-600 hover:bg-soft-card"
              }`}
              onClick={() => setCategory(c)}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              {CATEGORY_SHORT[c] ?? c}
            </motion.button>
          ))}
        </div>
        <p className="muted mt-3">Nivel de atención</p>
        <div className="btn-group mt-1.5 flex flex-wrap gap-1">
          <motion.button
            type="button"
            className={`rounded-lg px-3 py-2 text-sm font-medium ${
              careLevelId === null ? "bg-soft text-sky-600 shadow-sm" : "text-slate-600 hover:bg-soft"
            }`}
            onClick={() => setCareLevelId(null)}
            whileTap={{ scale: 0.98 }}
          >
            Todos
          </motion.button>
          {careLevels.map((cl) => (
            <motion.button
              key={cl.id}
              type="button"
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                careLevelId === cl.id ? "bg-soft text-sky-600 shadow-sm" : "text-slate-600 hover:bg-soft"
              }`}
              onClick={() => setCareLevelId(cl.id)}
              whileTap={{ scale: 0.98 }}
            >
              {cl.name.replace(/Nivel [I]+ - /i, "").slice(0, 20)}
            </motion.button>
          ))}
        </div>
      </motion.div>

      {error && (
        <motion.div className="card border-red-200 bg-red-50 text-red-800" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <b>Error</b>: {error}
        </motion.div>
      )}

      {showTermometro && (
        <motion.div
          className="card"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <b>Termómetro de salud (satisfacción del usuario)</b>
          <p className="muted mt-1">Medición de satisfacción por establecimiento o nivel de atención.</p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {satisfaccionIndicators.map((i, idx) => {
              const val = readings[i.id];
              const pct = val != null ? Math.min(100, Math.max(0, val)) : null;
              return (
                <motion.div
                  key={i.id}
                  className="rounded-xl border border-stone-200 bg-soft-card p-4"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 * idx }}
                  whileHover={{ y: -2 }}
                >
                  <p className="text-xs font-medium text-slate-500">{i.name}</p>
                  {pct != null ? (
                    <div className="mt-2">
                      <div className="h-3 overflow-hidden rounded-full bg-slate-200">
                        <motion.div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct}%`,
                            background: pct >= 70 ? "#22c55e" : pct >= 40 ? "#eab308" : "#ef4444",
                          }}
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.5, delay: 0.1 * idx }}
                        />
                      </div>
                      <span className="font-bold">{Number.isInteger(val) ? val : val.toFixed(1)}%</span>
                      {i.target != null && <span className="muted ml-2">Meta: {i.target}%</span>}
                    </div>
                  ) : (
                    <p className="muted mt-2">Sin dato</p>
                  )}
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      )}

      <motion.div
        className="card"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <b>Indicadores del tablero</b>
        {loading ? (
          <p className="muted mt-3">Cargando…</p>
        ) : indicators.length === 0 ? (
          <p className="muted mt-3">
            No hay indicadores en esta categoría. Crea indicadores en <strong>Indicadores</strong> y asigna una
            categoría.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Indicador</th>
                  <th>Categoría</th>
                  <th>Último valor</th>
                  <th>Unidad</th>
                  <th>Meta</th>
                </tr>
              </thead>
              <tbody>
                {indicators.map((i) => (
                  <tr key={i.id}>
                    <td>{i.name}</td>
                    <td>{i.category ? CATEGORY_LABELS[i.category] ?? i.category : "-"}</td>
                    <td>{readings[i.id] != null ? readings[i.id] : "-"}</td>
                    <td>{i.unit ?? "-"}</td>
                    <td>{i.target ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </motion.div>
    </div>
  );
}

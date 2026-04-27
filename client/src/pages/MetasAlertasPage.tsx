import { useEffect, useState } from "react";
import {
  listGoals,
  listIndicators,
  listCareLevels,
  createGoal,
  deleteGoal,
  type Goal,
  type Indicator,
  type CareLevel,
} from "../lib/api";

export function MetasAlertasPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  const [careLevels, setCareLevels] = useState<CareLevel[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [newIndicatorId, setNewIndicatorId] = useState("");
  const [newCareLevelId, setNewCareLevelId] = useState<string | null>(null);
  const [newTarget, setNewTarget] = useState("");
  const [newAlertBelow, setNewAlertBelow] = useState("");
  const [newAlertAbove, setNewAlertAbove] = useState("");

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const [g, i, c] = await Promise.all([
        listGoals({ year }),
        listIndicators(),
        listCareLevels(),
      ]);
      setGoals(g.items);
      setIndicators(i.items);
      setCareLevels(c.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [year]);

  const indicatorName = (id: string) => indicators.find((i) => i.id === id)?.name ?? id;
  const careLevelName = (id: string | null) =>
    id ? careLevels.find((c) => c.id === id)?.name ?? id : "Nacional";

  return (
    <div className="grid" style={{ gap: 14 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 22 }}>Metas y alertas tempranas</h1>
      </div>

      <div className="card">
        <div className="toolbar">
          <label className="toolbar">
            <span className="muted" style={{ marginRight: 8 }}>Año:</span>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[year - 1, year, year + 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="card">
        <b>Nueva meta / alerta</b>
        <div className="grid" style={{ marginTop: 10, gap: 10 }}>
          <label className="grid" style={{ gap: 4 }}>
            <span className="muted">Indicador</span>
            <select
              value={newIndicatorId}
              onChange={(e) => setNewIndicatorId(e.target.value)}
              style={{ maxWidth: 320 }}
            >
              <option value="">Seleccionar…</option>
              {indicators.filter((i) => i.active).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid" style={{ gap: 4 }}>
            <span className="muted">Nivel de atención (opcional)</span>
            <select
              value={newCareLevelId ?? ""}
              onChange={(e) => setNewCareLevelId(e.target.value || null)}
              style={{ maxWidth: 320 }}
            >
              <option value="">Nacional / todos</option>
              {careLevels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="toolbar" style={{ flexWrap: "wrap" }}>
            <label className="toolbar">
              <span className="muted" style={{ marginRight: 6 }}>Meta:</span>
              <input
                type="number"
                value={newTarget}
                onChange={(e) => setNewTarget(e.target.value)}
                placeholder="Valor meta"
                style={{ width: 100 }}
              />
            </label>
            <label className="toolbar">
              <span className="muted" style={{ marginRight: 6 }}>Alerta si &lt;</span>
              <input
                type="number"
                value={newAlertBelow}
                onChange={(e) => setNewAlertBelow(e.target.value)}
                placeholder="Umbral"
                style={{ width: 90 }}
              />
            </label>
            <label className="toolbar">
              <span className="muted" style={{ marginRight: 6 }}>Alerta si &gt;</span>
              <input
                type="number"
                value={newAlertAbove}
                onChange={(e) => setNewAlertAbove(e.target.value)}
                placeholder="Umbral"
                style={{ width: 90 }}
              />
            </label>
            <button
              className="btn btn-primary"
              onClick={async () => {
                if (!newIndicatorId || newTarget === "") return;
                setError(null);
                try {
                  await createGoal({
                    indicator_id: newIndicatorId,
                    care_level_id: newCareLevelId,
                    target_value: Number(newTarget),
                    alert_below: newAlertBelow.trim() ? Number(newAlertBelow) : null,
                    alert_above: newAlertAbove.trim() ? Number(newAlertAbove) : null,
                    year,
                  });
                  setNewIndicatorId("");
                  setNewCareLevelId(null);
                  setNewTarget("");
                  setNewAlertBelow("");
                  setNewAlertAbove("");
                  await refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Error");
                }
              }}
              disabled={!newIndicatorId || newTarget === ""}
            >
              Crear
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <div className="card" style={{ borderColor: "#fecaca", background: "#fff1f2" }}>
          <b>Error</b>: {error}
        </div>
      ) : null}

      <div className="card">
        <b>Metas y alertas ({year})</b>
        {loading ? (
          <div className="muted" style={{ marginTop: 8 }}>Cargando…</div>
        ) : goals.length === 0 ? (
          <div className="muted" style={{ marginTop: 8 }}>No hay metas configuradas para este año.</div>
        ) : (
          <table style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>Indicador</th>
                <th>Nivel</th>
                <th>Meta</th>
                <th>Alerta &lt;</th>
                <th>Alerta &gt;</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {goals.map((g) => (
                <tr key={g.id}>
                  <td>{indicatorName(g.indicator_id)}</td>
                  <td>{careLevelName(g.care_level_id)}</td>
                  <td>{g.target_value}</td>
                  <td>{g.alert_below ?? "-"}</td>
                  <td>{g.alert_above ?? "-"}</td>
                  <td>
                    <button
                      className="btn btn-danger"
                      onClick={async () => {
                        if (!confirm("¿Eliminar esta meta?")) return;
                        try {
                          await deleteGoal(g.id);
                          await refresh();
                        } catch (e) {
                          setError(e instanceof Error ? e.message : "Error");
                        }
                      }}
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

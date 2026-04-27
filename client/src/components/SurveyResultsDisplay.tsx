import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { getSurveyInstance } from "../lib/api";

export type SurveyInstanceData = Awaited<ReturnType<typeof getSurveyInstance>>;

const scale4OptionOrder = ["Muy bien", "Bien", "Regular", "Mal"];
function scale4OrderIndex(optText?: string) {
  const t = (optText ?? "").trim().toLowerCase();
  if (t.includes("muy") && t.includes("bien")) return 0;
  if (t.includes("regular")) return 2;
  if (t.includes("mal")) return 3;
  if (t === "bien" || t.includes("bien")) return 1;
  return 999;
}

function sortedRows(instanceData: SurveyInstanceData) {
  const questionByNum = new Map(instanceData.questions.map((q) => [q.number, q]));
  const groups: Array<{ qn: number; rows: typeof instanceData.rows }> = [];
  const groupIndex = new Map<number, number>();
  instanceData.rows.forEach((row) => {
    const qn = row.question_number;
    const idx = groupIndex.get(qn);
    if (idx == null) {
      groupIndex.set(qn, groups.length);
      groups.push({ qn, rows: [row] });
    } else {
      groups[idx].rows.push(row);
    }
  });
  return groups.flatMap((g) => {
    const q = questionByNum.get(g.qn);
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
}

export function SurveyResultsCard({
  instanceData,
  compact = false,
}: {
  instanceData: SurveyInstanceData;
  compact?: boolean;
}) {
  const n = instanceData.respondentCount || 0;
  const sortedInstanceRows = sortedRows(instanceData);
  const chartData = instanceData.rows
    .filter((r) =>
      ["scale_4", "yes_no", "multiple_choice"].includes(
        (instanceData.questions.find((q) => q.number === r.question_number)?.type) ?? ""
      )
    )
    .reduce((acc, row) => {
      const total = row.respondents.length;
      const pct = n > 0 ? Math.round((total / n) * 1000) / 10 : 0;
      const displayName = (row.question_text || row.question_number || "").trim() || row.question_number;
      const existing = acc.find((x: { questionNumber: string }) => x.questionNumber === row.question_number);
      if (!existing) acc.push({ name: displayName, questionNumber: row.question_number, [row.option_text]: pct });
      else existing[row.option_text] = pct;
      return acc;
    }, [] as { name: string; questionNumber: string; [k: string]: number | string }[]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        <strong>{instanceData.evaluation_date}</strong>
        {instanceData.care_level_name && ` · ${instanceData.care_level_name}`}
        {instanceData.evaluator_label ? ` · ${instanceData.evaluator_label}` : ""} · {n} encuestados
      </p>
      <div className="overflow-x-auto border border-stone-200 rounded-lg">
        <table className="w-full border-collapse text-sm" style={{ minWidth: 380 }}>
          <thead>
            <tr className="bg-slate-100">
              <th className="text-left px-3 py-2 border border-stone-200 font-semibold text-slate-800">
                Pregunta / Opción
              </th>
              <th className="text-center px-2 py-2 border border-stone-200 font-semibold text-slate-800">
                Total
              </th>
              <th className="text-center px-2 py-2 border border-stone-200 font-semibold text-slate-800">%</th>
            </tr>
          </thead>
          <tbody>
            {sortedInstanceRows.map((row, idx) => {
              const total = row.respondents.length;
              const pct = n > 0 ? Math.round((total / n) * 1000) / 10 : 0;
              const isFirst = idx === 0 || sortedInstanceRows[idx - 1].question_number !== row.question_number;
              return (
                <tr
                  key={`${row.question_id}-${row.option_id}`}
                  className={idx % 2 === 0 ? "bg-panel" : "bg-slate-50/50"}
                >
                  <td className="px-3 py-1.5 border border-stone-200 text-slate-700">
                    {isFirst && (
                      <>
                        <span className="font-medium">{row.question_text || row.question_number}</span>
                        {row.question_text && (
                          <span className="text-xs text-slate-500 block mt-0.5">{row.question_number}</span>
                        )}
                      </>
                    )}
                    <span className={!isFirst ? "pl-4" : ""}>{row.option_text}</span>
                  </td>
                  <td className="px-2 py-1.5 border border-stone-200 text-center">{total}</td>
                  <td className="px-2 py-1.5 border border-stone-200 text-center font-medium">{pct}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {chartData.length > 0 && (
        <div className="space-y-8">
          {chartData.map((item) => (
            <div key={item.questionNumber}>
              <p className="text-sm font-medium text-slate-700 mb-2">{item.name}</p>
              <div className={compact ? "h-[180px]" : "h-[220px]"}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[item]} margin={{ top: 8, right: 8, left: 8, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} hide />
                    <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} />
                    <Tooltip formatter={(v: number) => [`${v}%`, ""]} />
                    <Bar dataKey="Mal" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Regular" stackId="a" fill="#eab308" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Bien" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Muy bien" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="SI" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="NO" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Mismo día (1 a 3 horas)" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Mismo día (3 a 6 horas)" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Siguiente día" stackId="a" fill="#eab308" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Una semana" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="TIEMPO DE ESPERA" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="TRATO DEL PERSONAL" stackId="a" fill="#eab308" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="INSTALACIONES" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="OTROS" stackId="a" fill="#64748b" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Otros (escribir)" stackId="a" fill="#64748b" radius={[0, 0, 0, 0]} />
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

export function SurveyComparisonCard({
  instanceData,
  compareInstanceData,
}: {
  instanceData: SurveyInstanceData;
  compareInstanceData: SurveyInstanceData;
}) {
  const n1 = instanceData.respondentCount || 0;
  const n2 = compareInstanceData.respondentCount || 0;
  const rowsByKey = new Map(
    compareInstanceData.rows.map((r) => [`${r.question_id}:${r.option_id}`, r])
  );
  const questionByNum = new Map(instanceData.questions.map((q) => [q.number, q]));
  const sortedInstanceRows = sortedRows(instanceData);
  const chartRows = instanceData.rows.filter((r) =>
    ["scale_4", "yes_no", "multiple_choice"].includes(questionByNum.get(r.question_number)?.type ?? "")
  );
  const comparisonData = chartRows.map((row) => {
    const row2 = rowsByKey.get(`${row.question_id}:${row.option_id}`);
    const pct1 = n1 > 0 ? Math.round((row.respondents.length / n1) * 1000) / 10 : 0;
    const pct2 = n2 > 0 ? Math.round(((row2?.respondents.length ?? 0) / n2) * 1000) / 10 : 0;
    return {
      name: `${row.question_number} ${row.option_text}`,
      "Enc. 1 (%)": pct1,
      "Enc. 2 (%)": pct2,
    };
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Comparando: <strong>{instanceData.evaluation_date}</strong>
        {instanceData.evaluator_label ? ` · ${instanceData.evaluator_label}` : ""} ({n1} enc.) vs{" "}
        <strong>{compareInstanceData.evaluation_date}</strong>
        {compareInstanceData.evaluator_label ? ` · ${compareInstanceData.evaluator_label}` : ""} ({n2} enc.)
      </p>
      <div className="overflow-x-auto border border-stone-200 rounded-lg">
        <table className="w-full border-collapse text-sm" style={{ minWidth: 520 }}>
          <thead>
            <tr className="bg-slate-100">
              <th className="text-left px-3 py-2 border border-stone-200 font-semibold text-slate-800">
                Pregunta / Opción
              </th>
              <th className="text-center px-2 py-2 border border-stone-200 font-semibold text-sky-800">
                Enc. 1 Total
              </th>
              <th className="text-center px-2 py-2 border border-stone-200 font-semibold text-sky-800">
                Enc. 1 %
              </th>
              <th className="text-center px-2 py-2 border border-stone-200 font-semibold text-amber-800">
                Enc. 2 Total
              </th>
              <th className="text-center px-2 py-2 border border-stone-200 font-semibold text-amber-800">
                Enc. 2 %
              </th>
              <th className="text-center px-2 py-2 border border-stone-200 font-semibold text-slate-800">
                Dif. (pp)
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedInstanceRows.map((row, idx) => {
              const key = `${row.question_id}:${row.option_id}`;
              const row2 = rowsByKey.get(key);
              const total1 = row.respondents.length;
              const total2 = row2?.respondents.length ?? 0;
              const pct1 = n1 > 0 ? Math.round((total1 / n1) * 1000) / 10 : 0;
              const pct2 = n2 > 0 ? Math.round((total2 / n2) * 1000) / 10 : 0;
              const diff = pct1 - pct2;
              const isFirst = idx === 0 || sortedInstanceRows[idx - 1].question_number !== row.question_number;
              return (
                <tr key={key} className={idx % 2 === 0 ? "bg-panel" : "bg-slate-50/50"}>
                  <td className="px-3 py-1.5 border border-stone-200 text-slate-700">
                    {isFirst && (
                      <>
                        <span className="font-medium">{row.question_text || row.question_number}</span>
                        {row.question_text && (
                          <span className="text-xs text-slate-500 block mt-0.5">{row.question_number}</span>
                        )}
                      </>
                    )}
                    <span className={!isFirst ? "pl-4" : ""}>{row.option_text}</span>
                  </td>
                  <td className="px-2 py-1.5 border border-stone-200 text-center">{total1}</td>
                  <td className="px-2 py-1.5 border border-stone-200 text-center font-medium text-sky-700">
                    {pct1}%
                  </td>
                  <td className="px-2 py-1.5 border border-stone-200 text-center">{total2}</td>
                  <td className="px-2 py-1.5 border border-stone-200 text-center font-medium text-amber-700">
                    {pct2}%
                  </td>
                  <td
                    className={`px-2 py-1.5 border border-stone-200 text-center font-medium ${
                      diff > 0 ? "text-green-600" : diff < 0 ? "text-red-600" : "text-slate-500"
                    }`}
                  >
                    {diff > 0 ? "+" : ""}
                    {diff} pp
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {comparisonData.length > 0 && (
        <div>
          <p className="text-sm font-medium text-slate-700 mb-2">Gráfica comparativa</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 8, right: 8, left: 8, bottom: 60 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" height={50} />
                <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} width={28} />
                <Tooltip formatter={(v: number) => [`${v}%`, ""]} />
                <Bar dataKey="Enc. 1 (%)" fill="#0ea5e9" radius={[3, 3, 0, 0]} name="Encuesta 1" />
                <Bar dataKey="Enc. 2 (%)" fill="#f59e0b" radius={[3, 3, 0, 0]} name="Encuesta 2" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

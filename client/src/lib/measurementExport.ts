import { getVisitData, type VisitCriterion, type VisitStandard, type VisitSummary } from "./api";

export type MeasurementExportFormat = "html" | "json" | "word" | "pdf";

export type MeasurementExportVisitRow = {
  summary: VisitSummary;
  total_criteria: number | null;
  standards: VisitStandard[];
};

export type MeasurementExportPayload = {
  exported_at: string;
  export_type: "measurement_with_followups";
  base: {
    evaluation_date: string;
    care_level_id: string;
    care_level_name: string;
    evaluator_label: string;
  };
  visits: MeasurementExportVisitRow[];
};

function visitBaseKey(v: VisitSummary): string {
  return `${v.evaluation_date}|${v.care_level_id ?? ""}|${v.evaluator_label ?? ""}`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeFilenamePart(s: string, max: number): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max);
}

export function measurementExportBaseFilename(visit: VisitSummary): string {
  return `medicion-${visit.evaluation_date}-${safeFilenamePart(visit.care_level_name || "centro", 40)}-${safeFilenamePart(visit.evaluator_label || "sin-evaluador", 28)}`;
}

function criterionDecision(c: VisitCriterion): "Sí" | "No" | "N/A" | "—" {
  const f = c.finding;
  if (!f) return "—";
  const ordered = [f.cumple_1, f.cumple_2, f.cumple_3, f.observacion_1, f.observacion_2, f.observacion_3, f.cumple];
  const firstBinary = ordered.find((v) => v === 0 || v === 1);
  if (firstBinary === 1) return "Sí";
  if (firstBinary === 0) return "No";
  if (ordered.some((v) => v === 2)) return "N/A";
  return "—";
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function measurementExportStylesCss(): string {
  return `
    body { font-family: Segoe UI, system-ui, sans-serif; margin: 24px; color: #0f172a; line-height: 1.45; }
    h1 { font-size: 1.35rem; margin: 0 0 8px; }
    .meta { color: #475569; font-size: 0.9rem; margin-bottom: 24px; }
    h2 { font-size: 1.05rem; margin: 28px 0 10px; border-bottom: 2px solid #0ea5e9; padding-bottom: 4px; }
    h3 { font-size: 0.95rem; margin: 16px 0 8px; color: #334155; }
    table { width: 100%; border-collapse: collapse; font-size: 0.82rem; margin-bottom: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; }
    .dec-si { color: #15803d; font-weight: 600; }
    .dec-no { color: #b91c1c; font-weight: 600; }
    .dec-na { color: #b45309; font-weight: 600; }
    .foot { margin-top: 32px; font-size: 0.75rem; color: #94a3b8; }
    @media print { body { margin: 12mm; } }
  `;
}

function measurementVisitSectionsHtml(payload: MeasurementExportPayload): string {
  return payload.visits
    .map((row, idx) => {
      const s = row.summary;
      const sk = s.session_key && s.session_key !== "default" ? s.session_key : "Principal";
      const pct = s.compliance_pct ?? 0;
      const stdHtml = row.standards
        .map((st) => {
          const rows = st.criteria
            .map((c) => {
              const dec = criterionDecision(c);
              const decClass =
                dec === "Sí" ? "dec-si" : dec === "No" ? "dec-no" : dec === "N/A" ? "dec-na" : "";
              const obs = c.finding?.observation?.trim() ? escapeHtml(c.finding.observation.trim()) : "—";
              return `<tr><td>${escapeHtml(c.code)}</td><td>${escapeHtml(c.name)}</td><td class="${decClass}">${escapeHtml(
                dec
              )}</td><td>${obs}</td></tr>`;
            })
            .join("");
          return `<h3>${escapeHtml(st.name)} <span style="color:#64748b;font-weight:normal">(${escapeHtml(st.code)})</span></h3>
            <table><thead><tr><th>Código</th><th>Criterio</th><th>Resultado</th><th>Observación</th></tr></thead><tbody>${rows}</tbody></table>`;
        })
        .join("");
      return `<section>
        <h2>Visita ${idx + 1} · Espacio: ${escapeHtml(String(sk))} · Cumplimiento: ${pct}%</h2>
        <p class="meta">Fecha: ${escapeHtml(s.evaluation_date)} · Centro: ${escapeHtml(s.care_level_name)} · Evaluador: ${escapeHtml(
        s.evaluator_label || "—"
      )}</p>
        ${stdHtml}
      </section>`;
    })
    .join("");
}

function measurementExportBodyInner(payload: MeasurementExportPayload): string {
  return `
  <h1>Exportación de medición y seguimientos</h1>
  <p class="meta">
    Generado: ${escapeHtml(payload.exported_at)} ·
    Fecha medición: ${escapeHtml(payload.base.evaluation_date)} ·
    ${escapeHtml(payload.base.care_level_name)} ·
    ${escapeHtml(payload.base.evaluator_label || "—")}
  </p>
  ${measurementVisitSectionsHtml(payload)}
  <p class="foot">Archivo generado desde el Tablero de Comando Digital.</p>`;
}

export function measurementExportHtmlDocument(payload: MeasurementExportPayload): string {
  const css = measurementExportStylesCss();
  const body = measurementExportBodyInner(payload);
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Medición — ${escapeHtml(payload.base.evaluation_date)}</title>
  <style>${css}</style>
</head>
<body>${body}</body>
</html>`;
}

/** HTML con marcas Office; Word abre el archivo .doc correctamente en la mayoría de equipos Windows. */
export function measurementExportWordDocument(payload: MeasurementExportPayload): string {
  const css = measurementExportStylesCss();
  const body = measurementExportBodyInner(payload);
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <meta name="ProgId" content="Word.Document" />
  <meta name="Generator" content="Microsoft Word" />
  <title>Medición — ${escapeHtml(payload.base.evaluation_date)}</title>
  <style>${css}</style>
</head>
<body>${body}</body>
</html>`;
}

export async function buildMeasurementExport(
  summaryItems: VisitSummary[],
  visit: VisitSummary
): Promise<MeasurementExportPayload> {
  const related = summaryItems
    .filter((v) => visitBaseKey(v) === visitBaseKey(visit))
    .sort((a, b) => (a.session_key ?? "default").localeCompare(b.session_key ?? "default"));
  const rows: MeasurementExportVisitRow[] = await Promise.all(
    related.map(async (v) => {
      const data = await getVisitData(
        v.evaluation_date,
        v.care_level_id,
        v.evaluator_label ?? "",
        v.session_key ?? null
      );
      return {
        summary: v,
        total_criteria: data.total_criteria ?? null,
        standards: data.items,
      };
    })
  );
  return {
    exported_at: new Date().toISOString(),
    export_type: "measurement_with_followups",
    base: {
      evaluation_date: visit.evaluation_date,
      care_level_id: visit.care_level_id ?? "",
      care_level_name: visit.care_level_name,
      evaluator_label: visit.evaluator_label ?? "",
    },
    visits: rows,
  };
}

export function downloadMeasurementJson(payload: MeasurementExportPayload, visit: VisitSummary): void {
  const fn = `${measurementExportBaseFilename(visit)}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  triggerDownload(blob, fn);
}

export function downloadMeasurementHtml(payload: MeasurementExportPayload, visit: VisitSummary): void {
  const fn = `${measurementExportBaseFilename(visit)}.html`;
  const html = measurementExportHtmlDocument(payload);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  triggerDownload(blob, fn);
}

export function downloadMeasurementWord(payload: MeasurementExportPayload, visit: VisitSummary): void {
  const fn = `${measurementExportBaseFilename(visit)}.doc`;
  const html = measurementExportWordDocument(payload);
  const blob = new Blob(["\ufeff" + html], { type: "application/msword;charset=utf-8" });
  triggerDownload(blob, fn);
}

/**
 * Genera un .pdf en el navegador (captura del mismo HTML que la exportación) y lo descarga.
 * Puede tardar unos segundos si el informe es muy largo.
 */
export async function downloadMeasurementPdf(
  payload: MeasurementExportPayload,
  visit: VisitSummary
): Promise<void> {
  const [{ default: html2canvas }, jspdfMod] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const JsPDF = jspdfMod.default;

  const host = document.createElement("div");
  host.setAttribute(
    "style",
    "position:absolute;left:-9999px;top:0;width:794px;max-width:794px;background:#ffffff;padding:20px;box-sizing:border-box"
  );
  const styleEl = document.createElement("style");
  styleEl.textContent = measurementExportStylesCss();
  host.appendChild(styleEl);
  const inner = document.createElement("div");
  inner.innerHTML = measurementExportBodyInner(payload);
  host.appendChild(inner);
  document.body.appendChild(host);

  try {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 150));

    const maxSide = 4096;
    const scale = Math.min(2, maxSide / Math.max(host.scrollWidth, host.scrollHeight, 1));

    const canvas = await html2canvas(host, {
      scale,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
    });

    const imgData = canvas.toDataURL("image/jpeg", 0.9);
    const pdf = new JsPDF({ orientation: "p", unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft > 0) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    pdf.save(`${measurementExportBaseFilename(visit)}.pdf`);
  } finally {
    host.remove();
  }
}

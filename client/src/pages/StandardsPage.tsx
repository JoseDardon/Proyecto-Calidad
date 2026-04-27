import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  listCareLevels,
  getVisitData,
  saveStandardFinding,
  listEvaluationSessions,
  createEvaluationSession,
  type VisitStandard,
  type VisitCriterion,
  type CareLevel,
  type EvaluationSessionItem,
} from "../lib/api";
import { LoadingSpinner } from "../components/LoadingSpinner";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

/** Número inicial del texto oficial (1., 2., 3.) para agrupar filas sin repetir la misma celda de estándar. */
function estandarSortKey(estandar: string | null | undefined): number {
  if (!estandar) return 99;
  const m = estandar.trim().match(/^(\d+)\s*\./);
  return m ? parseInt(m[1], 10) : 99;
}

function criterionListOrder(c: VisitCriterion): number {
  const code = c.code ?? "";
  const m = code.match(/_C(\d+)$/);
  return m ? parseInt(m[1], 10) : 0;
}

type VisitKind = "medicion" | "seguimiento";

function parseEvaluatorWithKind(raw: string | null | undefined): { kind: VisitKind; name: string } {
  const v = (raw || "").trim();
  if (!v) return { kind: "medicion", name: "" };
  if (v.startsWith("[S]")) return { kind: "seguimiento", name: v.replace(/^\[S\]\s*/i, "") };
  if (v.startsWith("[M]")) return { kind: "medicion", name: v.replace(/^\[M\]\s*/i, "") };
  return { kind: "medicion", name: v };
}

function buildEvaluatorLabel(kind: VisitKind, name: string): string {
  const prefix = kind === "seguimiento" ? "[S]" : "[M]";
  const clean = name.trim();
  return clean ? `${prefix} ${clean}` : prefix;
}

/** EXTRAMUROS: el Excel mezcla filas de distintos estándares; ordenamos 1→2→3 para un solo bloque por texto oficial. */
function sortExtramurosCriteriaByEstandar(crits: VisitCriterion[]): VisitCriterion[] {
  return [...crits].sort((a, b) => {
    const ka = estandarSortKey(a.estandar);
    const kb = estandarSortKey(b.estandar);
    if (ka !== kb) return ka - kb;
    return criterionListOrder(a) - criterionListOrder(b);
  });
}

/** Medio de evaluación en tabla = observación (encabezado y estilo), no "Registro". */
function observationEvalColumns(code: string): boolean {
  return code === "EXTRAMUROS" || code === "ADM_REG";
}

/** EMB: solo filas cuyo medio menciona observación llevan bloque obs + reg; el resto solo registro (tres columnas). */
function embMedioIncludesObservacion(medio: string | null | undefined): boolean {
  if (!medio) return false;
  return /observaci[oó]n/i.test(medio);
}

function normalizeEmbCriterionTitle(s: string): string {
  return s.trim().replace(/\.\s*$/, "").replace(/\s+/g, " ").toLowerCase();
}

/** Texto oficial en BD (EMB · preconsulta): solo observación. */
const EMB_OBS_ONLY_CRITERION_NORM =
  "identifica signos y síntomas de peligro y prioriza su atención con el proveedor de la consulta";

/**
 * EMB estándar 2 · bloque "Atención en consulta" (19 criterios = EMB_C6…EMB_C24).
 * Numeración local 1–19 como en la guía: solo obs = ítems 2, 11, 13, 18, 19; solo reg = 6, 8, 15–17.
 */
const EMB_ATENCION_CONSULTA_OBS_ONLY_CODES = new Set([
  "EMB_C7",
  "EMB_C16",
  "EMB_C18",
  "EMB_C23",
  "EMB_C24",
]);

const EMB_ATENCION_CONSULTA_REG_ONLY_CODES = new Set([
  "EMB_C11",
  "EMB_C13",
  "EMB_C20",
  "EMB_C21",
  "EMB_C22",
]);

/** Medio sin la palabra "Observación" pero la guía pide evaluar obs + registro (ítem 7 atención en consulta). */
const EMB_FORCE_DUAL_CODES = new Set(["EMB_C12"]);

/**
 * EMB · "ATENCIÓN EN POST-CONSULTA" (estándares 4–6 del instrumento; EMB_C36…C51).
 * Est.4: ítems 2,3,6 solo obs; 4 solo reg. Est.5: 1,2,5 solo reg; 3,4 solo obs. Est.6: 1 solo obs; 3 solo reg.
 */
const EMB_POSTCONSULTA_OBS_ONLY_CODES = new Set([
  "EMB_C37",
  "EMB_C38",
  "EMB_C41",
  "EMB_C44",
  "EMB_C45",
  "EMB_C49",
]);

const EMB_POSTCONSULTA_REG_ONLY_CODES = new Set([
  "EMB_C39",
  "EMB_C42",
  "EMB_C43",
  "EMB_C46",
  "EMB_C51",
]);

function embCriterionSoloObservacion(c: VisitCriterion): boolean {
  if (normalizeEmbCriterionTitle(c.name) === EMB_OBS_ONLY_CRITERION_NORM) return true;
  if (!c.code) return false;
  return (
    EMB_ATENCION_CONSULTA_OBS_ONLY_CODES.has(c.code) || EMB_POSTCONSULTA_OBS_ONLY_CODES.has(c.code)
  );
}

function embCriterionSoloRegistroExplicitEmb(c: VisitCriterion): boolean {
  if (!c.code) return false;
  return (
    EMB_ATENCION_CONSULTA_REG_ONLY_CODES.has(c.code) || EMB_POSTCONSULTA_REG_ONLY_CODES.has(c.code)
  );
}

type EmbEvalRowMode = "obs_only" | "dual" | "reg_only";

/** EXTRAMUROS (secciones con tabla Obs/Reg): además de EMB-like modes, “un Sí/No de observación y uno de registro”. */
type ExtramurosEvalMode = EmbEvalRowMode | "single_pair";

const EXTRAMUROS_DUAL_SECTIONS = new Set([
  "ATENCIÓN PRENATAL",
  "ATENCIÓN DEL PUERPERIO",
  "ATENCIÓN AL NEONATO",
  "ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS",
]);

/** Primera sección con tabla Observación + Registros (misma lógica que `useLabOrEmbPartoDual` en el render). */
function sectionHasDualEvalTable(standardCode: string, section: string): boolean {
  const useExtramurosSixCol = standardCode === "EXTRAMUROS" && EXTRAMUROS_DUAL_SECTIONS.has(section);
  const useLabDual = standardCode === "LAB";
  const useEmbDual = standardCode === "EMB";
  const usePartoDual = standardCode === "PARTO";
  const usePuerpDual = standardCode === "PUERP";
  const useNeonCeDual = standardCode === "NEON_CE";
  const useLact5Dual = standardCode === "LACT_5";
  const useCortCultDual = standardCode === "CORT_CULT";
  return (
    useLabDual ||
    useEmbDual ||
    usePartoDual ||
    usePuerpDual ||
    useNeonCeDual ||
    useLact5Dual ||
    useExtramurosSixCol ||
    useCortCultDual
  );
}

function extramurosSixColRow(c: VisitCriterion, code: string): boolean {
  return code === "EXTRAMUROS" && EXTRAMUROS_DUAL_SECTIONS.has((c.section_header || "").trim());
}

function parseEstandarBlockNum(estandar: string | null | undefined): number {
  const m = (estandar || "").trim().match(/^(\d+)\s*\./);
  return m ? parseInt(m[1], 10) : 0;
}

/**
 * Modos por ítem dentro de cada texto de estándar (1., 2., …) en las secciones EXTRAMUROS con seis columnas.
 */
function extramurosEvalModeForSectionAndIndex(
  section: string,
  blockNum: number,
  idxInBlock: number
): ExtramurosEvalMode {
  if (section === "ATENCIÓN PRENATAL") {
    if (blockNum === 1 && idxInBlock >= 1 && idxInBlock <= 6) return "single_pair";
    if (blockNum === 2 && idxInBlock === 1) return "obs_only";
    if (blockNum === 3 && idxInBlock >= 1 && idxInBlock <= 3) return "reg_only";
    return "dual";
  }
  if (section === "ATENCIÓN DEL PUERPERIO") {
    if (blockNum === 1) {
      if (idxInBlock === 1) return "single_pair";
      if (idxInBlock === 4 || idxInBlock === 5 || idxInBlock === 6 || idxInBlock === 7) return "reg_only";
    }
    return "dual";
  }
  if (section === "ATENCIÓN AL NEONATO") {
    if (blockNum === 1) {
      if (idxInBlock === 1) return "single_pair";
      if (idxInBlock === 2 || idxInBlock === 3 || idxInBlock === 6) return "reg_only";
    }
    return "dual";
  }
  if (section === "ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS") {
    if (blockNum === 1 && (idxInBlock === 1 || idxInBlock === 2)) return "single_pair";
    if (blockNum === 2 && (idxInBlock === 1 || idxInBlock === 2 || idxInBlock === 3 || idxInBlock === 8))
      return "reg_only";
    return "dual";
  }
  return "dual";
}

function buildExtramurosEvalModeMap(criteria: VisitCriterion[]): Map<string, ExtramurosEvalMode> {
  const map = new Map<string, ExtramurosEvalMode>();
  const relevant = criteria.filter((c) => extramurosSixColRow(c, "EXTRAMUROS"));
  const byKey = new Map<string, VisitCriterion[]>();
  for (const c of relevant) {
    const sec = (c.section_header || "").trim();
    const e = (c.estandar || "").trim();
    const key = `${sec}|||${e}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(c);
  }
  for (const [, list] of byKey) {
    list.sort((a, b) => {
      const sa = a.sort_order ?? 0;
      const sb = b.sort_order ?? 0;
      if (sa !== sb) return sa - sb;
      return criterionListOrder(a) - criterionListOrder(b);
    });
    list.forEach((c, i) => {
      const idx = i + 1;
      const sec = (c.section_header || "").trim();
      const blockNum = parseEstandarBlockNum(c.estandar);
      map.set(c.id, extramurosEvalModeForSectionAndIndex(sec, blockNum, idx));
    });
  }
  return map;
}

function extramurosSlotCount(mode: ExtramurosEvalMode): number {
  if (mode === "single_pair") return 2;
  if (mode === "dual") return 6;
  return 3;
}

/** LABORATORIO: mismos modos que extramuros (obs/reg, par único, etc.) según bloque 1.–4. del instrumento. */
type LabEvalMode = ExtramurosEvalMode;

function labEvalModeForBlockAndIndex(blockNum: number, idxInBlock: number): LabEvalMode {
  if (blockNum === 1) return "single_pair";
  if (blockNum === 2) {
    if (idxInBlock === 1 || idxInBlock === 2 || idxInBlock === 3 || idxInBlock === 4 || idxInBlock === 6)
      return "obs_only";
    return "dual";
  }
  if (blockNum === 3) {
    if (idxInBlock === 1) return "single_pair";
    return "dual";
  }
  if (blockNum === 4) {
    if (idxInBlock >= 1 && idxInBlock <= 3) return "single_pair";
    return "dual";
  }
  return "dual";
}

function buildLabEvalModeMap(criteria: VisitCriterion[]): Map<string, LabEvalMode> {
  const map = new Map<string, LabEvalMode>();
  const byEstandar = new Map<string, VisitCriterion[]>();
  for (const c of criteria) {
    const e = (c.estandar || "").trim();
    if (!byEstandar.has(e)) byEstandar.set(e, []);
    byEstandar.get(e)!.push(c);
  }
  for (const [, list] of byEstandar) {
    list.sort((a, b) => {
      const sa = a.sort_order ?? 0;
      const sb = b.sort_order ?? 0;
      if (sa !== sb) return sa - sb;
      return criterionListOrder(a) - criterionListOrder(b);
    });
    list.forEach((c, i) => {
      const idx = i + 1;
      const blockNum = parseEstandarBlockNum(c.estandar);
      map.set(c.id, labEvalModeForBlockAndIndex(blockNum, idx));
    });
  }
  return map;
}

/** CORT_CULT: cortesía (est. 1) y pertinencia cultural (est. 2); varias filas solo observación. */
type CortCultEvalMode = ExtramurosEvalMode;

function cortCultEvalModeForBlockAndIndex(blockNum: number, idxInBlock: number): CortCultEvalMode {
  if (blockNum === 1) {
    if (
      idxInBlock === 1 ||
      idxInBlock === 2 ||
      idxInBlock === 3 ||
      idxInBlock === 4 ||
      idxInBlock === 5 ||
      idxInBlock === 6 ||
      idxInBlock === 8
    )
      return "obs_only";
    return "dual";
  }
  if (blockNum === 2) {
    if (idxInBlock >= 1 && idxInBlock <= 5) return "obs_only";
    return "dual";
  }
  return "dual";
}

function buildCortCultEvalModeMap(criteria: VisitCriterion[]): Map<string, CortCultEvalMode> {
  const map = new Map<string, CortCultEvalMode>();
  const byEstandar = new Map<string, VisitCriterion[]>();
  for (const c of criteria) {
    const e = (c.estandar || "").trim();
    if (!byEstandar.has(e)) byEstandar.set(e, []);
    byEstandar.get(e)!.push(c);
  }
  for (const [, list] of byEstandar) {
    list.sort((a, b) => {
      const sa = a.sort_order ?? 0;
      const sb = b.sort_order ?? 0;
      if (sa !== sb) return sa - sb;
      return criterionListOrder(a) - criterionListOrder(b);
    });
    list.forEach((c, i) => {
      const idx = i + 1;
      const blockNum = parseEstandarBlockNum(c.estandar);
      map.set(c.id, cortCultEvalModeForBlockAndIndex(blockNum, idx));
    });
  }
  return map;
}

function embRowEvalMode(c: VisitCriterion): EmbEvalRowMode {
  if (embCriterionSoloObservacion(c)) return "obs_only";
  if (embCriterionSoloRegistroExplicitEmb(c)) return "reg_only";
  if (c.code && EMB_FORCE_DUAL_CODES.has(c.code)) return "dual";
  if (embMedioIncludesObservacion(c.medio_verificacion)) return "dual";
  return "reg_only";
}

/** Instrumento completo (Excel / migración por sort_order): labor 1–30 + neonatal 31+. Menos filas = seed compacto. */
const PARTO_FULL_INSTRUMENT_MIN_ROWS = 31;

/**
 * Seed compacto (≈28 filas): reglas por código PARTO_C1…C28 alineadas al listado antiguo de `db.ts`.
 */
function partoRowEvalModeLegacyByCode(c: VisitCriterion): EmbEvalRowMode {
  if (!c.code?.startsWith("PARTO_C")) return "dual";
  const n = parseInt(c.code.slice("PARTO_C".length), 10);
  if (Number.isNaN(n)) return "dual";
  if (n >= 1 && n <= 8) return "dual";
  if (n >= 9 && n <= 12) return "reg_only";
  if (n === 13 || n === 14) return "dual";
  if (n === 15 || n === 16) return "reg_only";
  if (n === 17) return "reg_only";
  if (n >= 18 && n <= 20) return "dual";
  if (n >= 21 && n <= 28) {
    return n <= 26 ? "dual" : "reg_only";
  }
  return "dual";
}

function isPartoNeonatalBlock(c: VisitCriterion): boolean {
  const sec = (c.section_header || "").toUpperCase();
  const e = (c.estandar || "").trim();
  return sec.includes("NEONATAL") || /Todo neonato/i.test(e);
}

/**
 * Instrumento oficial: agrupa por texto `estandar` y aplica reglas por estándar 1–5 (labor).
 * Est.1: obs+reg · Est.2: solo registro · Est.3: ít.1–2 ambos, ít.3–4 solo reg · Est.4: ít.1 solo reg, resto ambos · Est.5: ít.1–6 ambos, ít.7–8 solo reg.
 * Neonatal (misma hoja): obs+reg.
 */
function buildPartoEvalModeMap(criteria: VisitCriterion[]): Map<string, EmbEvalRowMode> {
  const map = new Map<string, EmbEvalRowMode>();
  if (criteria.length < PARTO_FULL_INSTRUMENT_MIN_ROWS) {
    for (const c of criteria) {
      map.set(c.id, partoRowEvalModeLegacyByCode(c));
    }
    return map;
  }

  const sorted = [...criteria].sort((a, b) => {
    const sa = a.sort_order ?? 0;
    const sb = b.sort_order ?? 0;
    if (sa !== sb) return sa - sb;
    return criterionListOrder(a) - criterionListOrder(b);
  });

  let currentEstandar = "";
  let idxInBlock = 0;

  for (const c of sorted) {
    if (isPartoNeonatalBlock(c)) {
      map.set(c.id, "dual");
      continue;
    }

    const e = (c.estandar || "").trim();
    if (!e) {
      map.set(c.id, "dual");
      continue;
    }

    if (e !== currentEstandar) {
      currentEstandar = e;
      idxInBlock = 1;
    } else {
      idxInBlock++;
    }

    const m = e.match(/^(\d+)\s*\./);
    const blockNum = m ? parseInt(m[1], 10) : 0;
    let mode: EmbEvalRowMode = "dual";
    if (blockNum === 1) mode = "dual";
    else if (blockNum === 2) mode = "reg_only";
    else if (blockNum === 3) mode = idxInBlock <= 2 ? "dual" : "reg_only";
    else if (blockNum === 4) mode = idxInBlock === 1 ? "reg_only" : "dual";
    else if (blockNum === 5) mode = idxInBlock <= 6 ? "dual" : "reg_only";
    map.set(c.id, mode);
  }

  return map;
}

/**
 * Puerperio ambulatorio — sin `estandar` en BD (códigos alineados a sort_order del Excel completo).
 * Est.1 (C1–C5), Est.2 (C6–C17): ver reglas anteriores.
 * Est.4 (C26–C31): criterios 2, 3 y 6 solo obs.
 * Est.5 (C32–C38): criterios 4 y 5 solo obs.
 * Est.6 (C39–C41): criterio 3 solo reg.
 */
function puerpRowEvalModeLegacyByCode(c: VisitCriterion): EmbEvalRowMode {
  if (!c.code?.startsWith("PUERP_C")) return "dual";
  const n = parseInt(c.code.slice("PUERP_C".length), 10);
  if (Number.isNaN(n)) return "dual";
  if (n >= 1 && n <= 5) {
    if (n === 1 || n === 5) return "obs_only";
    if (n === 4) return "reg_only";
    return "dual";
  }
  if (n >= 6 && n <= 17) {
    const k = n - 5;
    if (k === 2 || k === 11 || k === 12) return "obs_only";
    if (k === 3 || k === 5 || k === 8 || k === 10) return "reg_only";
    return "dual";
  }
  if (n >= 26 && n <= 31) {
    const k = n - 25;
    if (k === 2 || k === 3 || k === 6) return "obs_only";
    return "dual";
  }
  if (n >= 32 && n <= 38) {
    const k = n - 31;
    if (k === 4 || k === 5) return "obs_only";
    return "dual";
  }
  if (n >= 39 && n <= 41) {
    const k = n - 38;
    if (k === 3) return "reg_only";
    return "dual";
  }
  return "dual";
}

function buildPuerpEvalModeMap(criteria: VisitCriterion[]): Map<string, EmbEvalRowMode> {
  const map = new Map<string, EmbEvalRowMode>();
  const sorted = [...criteria].sort((a, b) => {
    const sa = a.sort_order ?? 0;
    const sb = b.sort_order ?? 0;
    if (sa !== sb) return sa - sb;
    return criterionListOrder(a) - criterionListOrder(b);
  });

  let currentEstandar = "";
  let idxInBlock = 0;

  for (const c of sorted) {
    const e = (c.estandar || "").trim();
    if (!e) {
      map.set(c.id, puerpRowEvalModeLegacyByCode(c));
      continue;
    }

    if (e !== currentEstandar) {
      currentEstandar = e;
      idxInBlock = 1;
    } else {
      idxInBlock++;
    }

    const m = e.match(/^(\d+)\s*\./);
    const blockNum = m ? parseInt(m[1], 10) : 0;
    let mode: EmbEvalRowMode = "dual";
    if (blockNum === 1) {
      if (idxInBlock === 1 || idxInBlock === 5) mode = "obs_only";
      else if (idxInBlock === 4) mode = "reg_only";
      else mode = "dual";
    } else if (blockNum === 2) {
      if (idxInBlock === 2 || idxInBlock === 11 || idxInBlock === 12) mode = "obs_only";
      else if (idxInBlock === 3 || idxInBlock === 5 || idxInBlock === 8 || idxInBlock === 10)
        mode = "reg_only";
      else mode = "dual";
    } else if (blockNum === 4) {
      if (idxInBlock === 2 || idxInBlock === 3 || idxInBlock === 6) mode = "obs_only";
      else mode = "dual";
    } else if (blockNum === 5) {
      if (idxInBlock === 4 || idxInBlock === 5) mode = "obs_only";
      else mode = "dual";
    } else if (blockNum === 6) {
      if (idxInBlock === 3) mode = "reg_only";
      else mode = "dual";
    }
    map.set(c.id, mode);
  }

  return map;
}

/** Neonatal consulta externa: instrumento completo = 30 criterios (Excel); el seed compacto de 15 filas no replica el mismo orden. */
const NEON_CE_FULL_MIN_ROWS = 30;

/**
 * Sin `estandar` y con 30+ filas: códigos NEON_CE_Cn alineados a sort_order del Excel.
 * Est.1 (C1–C6): criterios 1 y 6 solo obs.
 * Est.2 (C7–C15): criterios 3, 5 y 7 solo reg; 8 y 9 solo obs.
 * Est.3 (C16–C24): dual.
 * Est.4 (C25–C30): criterios 2 y 3 solo obs.
 */
function neonCeRowEvalModeLegacyByCode(c: VisitCriterion, totalCriteria: number): EmbEvalRowMode {
  if (totalCriteria < NEON_CE_FULL_MIN_ROWS) return "dual";
  if (!c.code?.startsWith("NEON_CE_C")) return "dual";
  const n = parseInt(c.code.slice("NEON_CE_C".length), 10);
  if (Number.isNaN(n)) return "dual";
  if (n >= 1 && n <= 6) {
    if (n === 1 || n === 6) return "obs_only";
    return "dual";
  }
  if (n >= 7 && n <= 15) {
    const k = n - 6;
    if (k === 3 || k === 5 || k === 7) return "reg_only";
    if (k === 8 || k === 9) return "obs_only";
    return "dual";
  }
  if (n >= 25 && n <= 30) {
    const k = n - 24;
    if (k === 2 || k === 3) return "obs_only";
    return "dual";
  }
  return "dual";
}

function buildNeonCeEvalModeMap(criteria: VisitCriterion[]): Map<string, EmbEvalRowMode> {
  const map = new Map<string, EmbEvalRowMode>();
  const sorted = [...criteria].sort((a, b) => {
    const sa = a.sort_order ?? 0;
    const sb = b.sort_order ?? 0;
    if (sa !== sb) return sa - sb;
    return criterionListOrder(a) - criterionListOrder(b);
  });
  const nTotal = criteria.length;

  let currentEstandar = "";
  let idxInBlock = 0;

  for (const c of sorted) {
    const e = (c.estandar || "").trim();
    if (!e) {
      map.set(c.id, neonCeRowEvalModeLegacyByCode(c, nTotal));
      continue;
    }

    if (e !== currentEstandar) {
      currentEstandar = e;
      idxInBlock = 1;
    } else {
      idxInBlock++;
    }

    const m = e.match(/^(\d+)\s*\./);
    const blockNum = m ? parseInt(m[1], 10) : 0;
    let mode: EmbEvalRowMode = "dual";
    if (blockNum === 1) {
      if (idxInBlock === 1 || idxInBlock === 6) mode = "obs_only";
      else mode = "dual";
    } else if (blockNum === 2) {
      if (idxInBlock === 3 || idxInBlock === 5 || idxInBlock === 7) mode = "reg_only";
      else if (idxInBlock === 8 || idxInBlock === 9) mode = "obs_only";
      else mode = "dual";
    } else if (blockNum === 4) {
      if (idxInBlock === 2 || idxInBlock === 3) mode = "obs_only";
      else mode = "dual";
    }
    map.set(c.id, mode);
  }

  return map;
}

/** LACT_5: modos por índice dentro de cada bloque del instrumento (estándares 1–6). */
function lact5EvalModeForBlockAndIndex(blockNum: number, idxInBlock: number): EmbEvalRowMode {
  switch (blockNum) {
    case 1:
      if (idxInBlock === 1 || idxInBlock === 5) return "obs_only";
      if (idxInBlock === 4) return "reg_only";
      return "dual";
    case 2:
      if (idxInBlock === 1 || idxInBlock === 4 || idxInBlock === 11) return "obs_only";
      return "dual";
    case 3:
      if (idxInBlock === 3 || idxInBlock === 5) return "reg_only";
      if (idxInBlock === 10 || idxInBlock === 11) return "obs_only";
      return "dual";
    case 4:
      if (idxInBlock === 1) return "obs_only";
      return "dual";
    case 5:
      if (idxInBlock === 2 || idxInBlock === 4 || idxInBlock === 7) return "obs_only";
      return "dual";
    case 6:
      if (idxInBlock === 3) return "reg_only";
      return "dual";
    default:
      return "dual";
  }
}

/** Sin columna `estandar`: inferir bloque por sort_order del seed (1–5, 6–16, …). */
function lact5LegacyBlockAndIndex(c: VisitCriterion): { blockNum: number; idxInBlock: number } | null {
  const so = c.sort_order;
  if (so == null || Number.isNaN(so)) return null;
  if (so >= 1 && so <= 5) return { blockNum: 1, idxInBlock: so };
  if (so >= 6 && so <= 16) return { blockNum: 2, idxInBlock: so - 5 };
  if (so >= 17 && so <= 27) return { blockNum: 3, idxInBlock: so - 16 };
  if (so >= 28 && so <= 38) return { blockNum: 4, idxInBlock: so - 27 };
  if (so >= 39 && so <= 45) return { blockNum: 5, idxInBlock: so - 38 };
  if (so >= 46 && so <= 48) return { blockNum: 6, idxInBlock: so - 45 };
  return null;
}

function buildLact5EvalModeMap(criteria: VisitCriterion[]): Map<string, EmbEvalRowMode> {
  const map = new Map<string, EmbEvalRowMode>();
  const sorted = [...criteria].sort((a, b) => {
    const sa = a.sort_order ?? 0;
    const sb = b.sort_order ?? 0;
    if (sa !== sb) return sa - sb;
    return criterionListOrder(a) - criterionListOrder(b);
  });

  let currentEstandar = "";
  let idxInBlock = 0;

  for (const c of sorted) {
    const e = (c.estandar || "").trim();
    if (!e) {
      const leg = lact5LegacyBlockAndIndex(c);
      map.set(
        c.id,
        leg ? lact5EvalModeForBlockAndIndex(leg.blockNum, leg.idxInBlock) : "dual"
      );
      continue;
    }

    if (e !== currentEstandar) {
      currentEstandar = e;
      idxInBlock = 1;
    } else {
      idxInBlock++;
    }

    const m = e.match(/^(\d+)\s*\./);
    const blockNum = m ? parseInt(m[1], 10) : 0;
    map.set(c.id, lact5EvalModeForBlockAndIndex(blockNum, idxInBlock));
  }

  return map;
}

export function StandardsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  /** La URL es la fuente de verdad (date / place / evaluator) para evitar bucles entre useEffects. */
  const queryKey = searchParams.toString();
  const rawDate = searchParams.get("date");
  const evaluationDate =
    rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayStr();
  const placeRaw = searchParams.get("place");
  const careLevelId = placeRaw && placeRaw !== "" ? placeRaw : null;
  const evaluatorRaw = searchParams.get("evaluator") ?? "";
  const parsedEvaluator = parseEvaluatorWithKind(evaluatorRaw);
  const visitTypeParam = searchParams.get("visitType");
  const visitKind: VisitKind =
    visitTypeParam === "seguimiento"
      ? "seguimiento"
      : visitTypeParam === "medicion"
        ? "medicion"
        : parsedEvaluator.kind;
  const evaluatorName = parsedEvaluator.name;
  const evaluatorLabel = buildEvaluatorLabel(visitKind, evaluatorName);

  const sessionKeyParam = searchParams.get("sessionKey");
  const visitSessionKeyForApi =
    sessionKeyParam && sessionKeyParam !== "default" ? sessionKeyParam : null;
  const uiActiveSessionKey = sessionKeyParam && sessionKeyParam !== "" ? sessionKeyParam : "default";

  const [careLevels, setCareLevels] = useState<CareLevel[]>([]);
  const [visitData, setVisitData] = useState<VisitStandard[]>([]);
  const [totalCriteriaInSystem, setTotalCriteriaInSystem] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [evaluationSessions, setEvaluationSessions] = useState<EvaluationSessionItem[]>([]);
  const [sessionBarCollapsed, setSessionBarCollapsed] = useState(false);
  const [creatingSessionKind, setCreatingSessionKind] = useState<"medicion" | "seguimiento" | null>(null);
  const [observationDraft, setObservationDraft] = useState<Record<string, string>>({});
  const measurementRef = useRef({ date: "", place: "" as string | null, evaluator: "" });
  // Evita que múltiples recargas concurrentes se pisen (la respuesta lenta sobreescribe la rápida).
  const loadSeqRef = useRef(0);
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const blockRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const partoEvalModeById = useMemo(() => {
    const p = visitData.find((s) => s.code === "PARTO");
    if (!p) return new Map<string, EmbEvalRowMode>();
    return buildPartoEvalModeMap(p.criteria);
  }, [visitData]);

  const puerpEvalModeById = useMemo(() => {
    const p = visitData.find((s) => s.code === "PUERP");
    if (!p) return new Map<string, EmbEvalRowMode>();
    return buildPuerpEvalModeMap(p.criteria);
  }, [visitData]);

  const neonCeEvalModeById = useMemo(() => {
    const p = visitData.find((s) => s.code === "NEON_CE");
    if (!p) return new Map<string, EmbEvalRowMode>();
    return buildNeonCeEvalModeMap(p.criteria);
  }, [visitData]);

  const lact5EvalModeById = useMemo(() => {
    const p = visitData.find((s) => s.code === "LACT_5");
    if (!p) return new Map<string, EmbEvalRowMode>();
    return buildLact5EvalModeMap(p.criteria);
  }, [visitData]);

  const extramurosEvalModeById = useMemo(() => {
    const p = visitData.find((s) => s.code === "EXTRAMUROS");
    if (!p) return new Map<string, ExtramurosEvalMode>();
    return buildExtramurosEvalModeMap(p.criteria);
  }, [visitData]);

  const labEvalModeById = useMemo(() => {
    const p = visitData.find((s) => s.code === "LAB");
    if (!p) return new Map<string, LabEvalMode>();
    return buildLabEvalModeMap(p.criteria);
  }, [visitData]);

  const cortCultEvalModeById = useMemo(() => {
    const p = visitData.find((s) => s.code === "CORT_CULT");
    if (!p) return new Map<string, CortCultEvalMode>();
    return buildCortCultEvalModeMap(p.criteria);
  }, [visitData]);

  const embeddedSessionBarSectionId = useMemo(() => {
    for (const st of visitData) {
      const seen = new Set<string>();
      for (const c of st.criteria) {
        const sec = c.section_header || "Sin sección";
        if (seen.has(sec)) continue;
        seen.add(sec);
        if (sectionHasDualEvalTable(st.code, sec)) return `${st.id}-${sec}`;
      }
    }
    return null;
  }, [visitData]);

  const loadVisitData = useCallback(
    async (
      date: string,
      place: string | null,
      evaluator: string,
      sessionKey: string | null,
      opts?: { silent?: boolean }
    ) => {
      const silent = opts?.silent ?? false;
      const seq = ++loadSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await getVisitData(date, place, evaluator.trim() || null, sessionKey);
        // No comparar con measurementRef aquí: tras await el ref puede adelantarse al cierre del guardado
        // y descartar una recarga válida; el seq ya evita respuestas obsoletas entre cargas concurrentes.
        if (seq !== loadSeqRef.current) return;
        setVisitData(res.items);
        setTotalCriteriaInSystem(res.total_criteria ?? null);
      } catch (e) {
        if (seq !== loadSeqRef.current) return;
        setError(e instanceof Error ? e.message : "Error al cargar");
      } finally {
        if (seq === loadSeqRef.current && !silent) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    listCareLevels().then((r) => setCareLevels(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    const d = new URLSearchParams(queryKey).get("date");
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set("date", todayStr());
          return p;
        },
        { replace: true }
      );
    }
  }, [queryKey, setSearchParams]);

  useEffect(() => {
    measurementRef.current = { date: evaluationDate, place: careLevelId, evaluator: evaluatorLabel };
  }, [evaluationDate, careLevelId, evaluatorLabel]);

  useEffect(() => {
    loadVisitData(evaluationDate, careLevelId, evaluatorLabel, visitSessionKeyForApi);
  }, [evaluationDate, careLevelId, evaluatorLabel, visitSessionKeyForApi, loadVisitData]);

  useEffect(() => {
    listEvaluationSessions(evaluationDate, careLevelId, evaluatorLabel)
      .then((r) => setEvaluationSessions(r.items))
      .catch(() => setEvaluationSessions([]));
  }, [evaluationDate, careLevelId, evaluatorLabel]);

  function scrollToBlock(id: string) {
    const el = blockRefs.current[id] ?? mainScrollRef.current?.querySelector(`[data-block="${id}"]`);
    if (el) (el as HTMLElement).scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSaveEval(
    criterionId: string,
    slot: { kind: "reg" | "obs"; idx: 1 | 2 | 3; value: 0 | 1 | 2 | null }
  ) {
    setError(null);
    setSavingId(criterionId);
    const c = visitData.flatMap((s) => s.criteria).find((x) => x.id === criterionId);
    const f = c?.finding;
    const obsDisplay = observationDraft[criterionId] ?? f?.observation ?? "";
    let c1 = f?.cumple_1 ?? null;
    let c2 = f?.cumple_2 ?? null;
    let c3 = f?.cumple_3 ?? null;
    let o1 = f?.observacion_1 ?? null;
    let o2 = f?.observacion_2 ?? null;
    let o3 = f?.observacion_3 ?? null;
    if (slot.kind === "reg") {
      if (slot.idx === 1) c1 = slot.value;
      if (slot.idx === 2) c2 = slot.value;
      if (slot.idx === 3) c3 = slot.value;
    } else {
      if (slot.idx === 1) o1 = slot.value;
      if (slot.idx === 2) o2 = slot.value;
      if (slot.idx === 3) o3 = slot.value;
    }
    try {
      await saveStandardFinding({
        criterion_id: criterionId,
        evaluation_date: evaluationDate,
        care_level_id: careLevelId,
        evaluator_label: evaluatorLabel.trim() || undefined,
        session_key: visitSessionKeyForApi ?? undefined,
        cumple_1: c1,
        cumple_2: c2,
        cumple_3: c3,
        observacion_1: o1,
        observacion_2: o2,
        observacion_3: o3,
        observation: obsDisplay || undefined,
      });
      // Compatibilidad: el campo legado `cumple` sigue siendo binario (0/1).
      const slotsLegacy = [c1, c2, c3, o1, o2, o3];
      const firstBinary = slotsLegacy.find((v) => v === 0 || v === 1);
      const legacyCumple = (firstBinary ?? 0) as 0 | 1;
      setVisitData((prev) =>
        prev.map((s) => ({
          ...s,
          criteria: s.criteria.map((cr) =>
            cr.id !== criterionId
              ? cr
              : {
                  ...cr,
                  finding: {
                    cumple: legacyCumple,
                    cumple_1: c1,
                    cumple_2: c2,
                    cumple_3: c3,
                    observacion_1: o1,
                    observacion_2: o2,
                    observacion_3: o3,
                    observation: obsDisplay || null,
                  },
                }
          ),
        }))
      );
      await loadVisitData(evaluationDate, careLevelId, evaluatorLabel, visitSessionKeyForApi, {
        silent: true,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSavingId(null);
    }
  }

  async function handleSaveObservation(criterionId: string, observation: string) {
    setError(null);
    setSavingId(criterionId);
    const c = visitData.flatMap((s) => s.criteria).find((x) => x.id === criterionId);
    const f = c?.finding;
    try {
      await saveStandardFinding({
        criterion_id: criterionId,
        evaluation_date: evaluationDate,
        care_level_id: careLevelId,
        evaluator_label: evaluatorLabel.trim() || undefined,
        session_key: visitSessionKeyForApi ?? undefined,
        cumple_1: f?.cumple_1 ?? null,
        cumple_2: f?.cumple_2 ?? null,
        cumple_3: f?.cumple_3 ?? null,
        observacion_1: f?.observacion_1 ?? null,
        observacion_2: f?.observacion_2 ?? null,
        observacion_3: f?.observacion_3 ?? null,
        observation: observation || undefined,
      });
      await loadVisitData(evaluationDate, careLevelId, evaluatorLabel, visitSessionKeyForApi, {
        silent: true,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSavingId(null);
    }
  }

  function startNewVisit() {
    const newDate = todayStr();
    measurementRef.current = { date: newDate, place: null, evaluator: buildEvaluatorLabel("medicion", "") };
    setObservationDraft({});
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set("date", newDate);
        p.delete("place");
        p.delete("evaluator");
        p.delete("sessionKey");
        p.set("visitType", "medicion");
        return p;
      },
      { replace: true }
    );
  }

  async function handleAddEvaluationSpace(kind: "medicion" | "seguimiento") {
    setCreatingSessionKind(kind);
    setError(null);
    try {
      const n = evaluationSessions.filter((s) => s.kind === kind).length + 1;
      const title = kind === "medicion" ? `Medición ${n}` : `Seguimiento ${n}`;
      const res = await createEvaluationSession({
        evaluation_date: evaluationDate,
        care_level_id: careLevelId,
        evaluator_label: evaluatorLabel.trim() || null,
        title,
        kind,
      });
      const list = await listEvaluationSessions(evaluationDate, careLevelId, evaluatorLabel);
      setEvaluationSessions(list.items);
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set("sessionKey", res.session_key);
          return p;
        },
        { replace: true }
      );
      await loadVisitData(evaluationDate, careLevelId, evaluatorLabel, res.session_key, { silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear el espacio");
    } finally {
      setCreatingSessionKind(null);
    }
  }

  function selectEvaluationSpace(sessionKey: string) {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (sessionKey === "default") p.delete("sessionKey");
        else p.set("sessionKey", sessionKey);
        return p;
      },
      { replace: true }
    );
  }

  const totalCriteria = visitData.reduce((acc, s) => acc + s.criteria.length, 0);
  const totalSlots = visitData.reduce(
    (acc, s) =>
      acc +
      s.criteria.reduce((a, c) => {
        if (extramurosSixColRow(c, s.code)) {
          const m = extramurosEvalModeById.get(c.id) ?? "dual";
          return a + extramurosSlotCount(m);
        }
        if (s.code === "LAB") {
          const m = labEvalModeById.get(c.id) ?? "dual";
          return a + extramurosSlotCount(m);
        }
        if (s.code === "CORT_CULT") {
          const m = cortCultEvalModeById.get(c.id) ?? "dual";
          return a + extramurosSlotCount(m);
        }
        if (s.code === "BIOSEG" || s.code === "INFRA") return a + 1;
        if (s.code === "EMB") {
          const mode = embRowEvalMode(c);
          return a + (mode === "dual" ? 6 : 3);
        }
        if (s.code === "PARTO") {
          const mode = partoEvalModeById.get(c.id) ?? "dual";
          return a + (mode === "dual" ? 6 : 3);
        }
        if (s.code === "PUERP") {
          const mode = puerpEvalModeById.get(c.id) ?? "dual";
          return a + (mode === "dual" ? 6 : 3);
        }
        if (s.code === "NEON_CE") {
          const mode = neonCeEvalModeById.get(c.id) ?? "dual";
          return a + (mode === "dual" ? 6 : 3);
        }
        if (s.code === "LACT_5") {
          const mode = lact5EvalModeById.get(c.id) ?? "dual";
          return a + (mode === "dual" ? 6 : 3);
        }
        return a + 3;
      }, 0),
    0
  );
  const filledSlots = visitData.reduce((acc, s) => {
    return acc + s.criteria.reduce((a, c) => {
      const f = c.finding;
      if (!f) return a;
      if (extramurosSixColRow(c, s.code)) {
        const m = extramurosEvalModeById.get(c.id) ?? "dual";
        let n = 0;
        if (m === "single_pair") {
          if (f.observacion_1 != null) n++;
          if (f.cumple_1 != null) n++;
        } else if (m === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        } else if (m === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        } else {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      if (s.code === "LAB") {
        const m = labEvalModeById.get(c.id) ?? "dual";
        let n = 0;
        if (m === "single_pair") {
          if (f.observacion_1 != null) n++;
          if (f.cumple_1 != null) n++;
        } else if (m === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        } else if (m === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        } else {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      if (s.code === "CORT_CULT") {
        const m = cortCultEvalModeById.get(c.id) ?? "dual";
        let n = 0;
        if (m === "single_pair") {
          if (f.observacion_1 != null) n++;
          if (f.cumple_1 != null) n++;
        } else if (m === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        } else if (m === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        } else {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      if (s.code === "BIOSEG" || s.code === "INFRA") {
        return a + (f.cumple_1 != null ? 1 : 0);
      }
      if (s.code === "EMB") {
        const mode = embRowEvalMode(c);
        let n = 0;
        if (mode === "dual" || mode === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        }
        if (mode === "dual" || mode === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      if (s.code === "PARTO") {
        const mode = partoEvalModeById.get(c.id) ?? "dual";
        let n = 0;
        if (mode === "dual" || mode === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        }
        if (mode === "dual" || mode === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      if (s.code === "PUERP") {
        const mode = puerpEvalModeById.get(c.id) ?? "dual";
        let n = 0;
        if (mode === "dual" || mode === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        }
        if (mode === "dual" || mode === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      if (s.code === "NEON_CE") {
        const mode = neonCeEvalModeById.get(c.id) ?? "dual";
        let n = 0;
        if (mode === "dual" || mode === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        }
        if (mode === "dual" || mode === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      if (s.code === "LACT_5") {
        const mode = lact5EvalModeById.get(c.id) ?? "dual";
        let n = 0;
        if (mode === "dual" || mode === "obs_only") {
          if (f.observacion_1 != null) n++;
          if (f.observacion_2 != null) n++;
          if (f.observacion_3 != null) n++;
        }
        if (mode === "dual" || mode === "reg_only") {
          if (f.cumple_1 != null) n++;
          if (f.cumple_2 != null) n++;
          if (f.cumple_3 != null) n++;
        }
        return a + n;
      }
      let n = 0;
      if (f.cumple_1 != null) n++;
      if (f.cumple_2 != null) n++;
      if (f.cumple_3 != null) n++;
      return a + n;
    }, 0);
  }, 0);
  const displayTotal = totalCriteriaInSystem ?? totalCriteria;
  const pct = totalSlots > 0 ? Math.round((filledSlots / totalSlots) * 100) : 0;

  function EvalCell({
    c,
    kind,
    idx,
    plain,
    observationTint,
  }: {
    c: VisitCriterion;
    kind: "obs" | "reg";
    idx: 1 | 2 | 3;
    plain?: boolean;
    /** Ambos bloques son observación (p. ej. prenatal extramuros): mismo estilo que Observación */
    observationTint?: boolean;
  }) {
    const val =
      kind === "obs"
        ? idx === 1
          ? c.finding?.observacion_1
          : idx === 2
            ? c.finding?.observacion_2
            : c.finding?.observacion_3
        : idx === 1
          ? c.finding?.cumple_1
          : idx === 2
            ? c.finding?.cumple_2
            : c.finding?.cumple_3;
    const bgTint =
      plain ? "" : observationTint || kind === "obs" ? "bg-sky-50/90" : "bg-amber-50/90";
    const emptyBtn = plain ? "bg-slate-100 text-slate-500 hover:bg-slate-200" : "bg-panel/70 text-slate-500 hover:bg-panel";
    return (
      <td className={`border border-slate-300 p-0 w-10 text-center align-middle ${bgTint}`}>
        <button
          type="button"
          className={`w-full h-7 min-h-[1.75rem] flex items-center justify-center text-[11px] leading-tight font-medium ${
            val === 1
              ? "bg-green-500 text-white"
              : val === 0
                ? "bg-red-500 text-white"
                : val === 2
                  ? "bg-amber-500 text-white"
                  : emptyBtn
          }`}
          onClick={() => {
            const next: 0 | 1 | 2 | null = val === 1 ? 0 : val === 0 ? 2 : val === 2 ? null : 1;
            handleSaveEval(c.id, { kind, idx, value: next });
          }}
          disabled={savingId === c.id}
        >
          {val === 1 ? "Sí" : val === 0 ? "No" : val === 2 ? "N/A" : "—"}
        </button>
      </td>
    );
  }

  function RegOnlyCell({ c, idx, observationStyle }: { c: VisitCriterion; idx: 1 | 2 | 3; observationStyle?: boolean }) {
    return (
      <EvalCell
        c={c}
        kind="reg"
        idx={idx}
        plain={!observationStyle}
        observationTint={!!observationStyle}
      />
    );
  }

  /** BIOSEG e INFRA: Sí / No / No aplica en botones; valor guardado en `cumple_1`. */
  function BiosegYesNoPair({ c }: { c: VisitCriterion }) {
    const val = c.finding?.cumple_1 ?? null;
    const bgTint = "bg-sky-50/90";
    const emptyBtn = "bg-panel/70 text-slate-500 hover:bg-panel";
    return (
      <>
        <td className={`border border-slate-300 p-0 w-12 text-center align-middle ${bgTint}`}>
          <button
            type="button"
            className={`w-full h-7 min-h-[1.75rem] flex items-center justify-center text-[11px] leading-tight font-medium ${
              val === 1 ? "bg-green-500 text-white" : emptyBtn
            }`}
            onClick={() => {
              const next: 0 | 1 | 2 | null = val === 1 ? null : 1;
              handleSaveEval(c.id, { kind: "reg", idx: 1, value: next });
            }}
            disabled={savingId === c.id}
          >
            Sí
          </button>
        </td>
        <td className={`border border-slate-300 p-0 w-12 text-center align-middle ${bgTint}`}>
          <button
            type="button"
            className={`w-full h-7 min-h-[1.75rem] flex items-center justify-center text-[11px] leading-tight font-medium ${
              val === 0 ? "bg-red-500 text-white" : emptyBtn
            }`}
            onClick={() => {
              const next: 0 | 1 | 2 | null = val === 0 ? null : 0;
              handleSaveEval(c.id, { kind: "reg", idx: 1, value: next });
            }}
            disabled={savingId === c.id}
          >
            No
          </button>
        </td>
        <td className={`border border-slate-300 p-0 w-[3.25rem] text-center align-middle ${bgTint}`}>
          <button
            type="button"
            className={`w-full h-7 min-h-[1.75rem] flex items-center justify-center text-[11px] leading-tight font-medium ${
              val === 2 ? "bg-amber-500 text-white" : emptyBtn
            }`}
            onClick={() => {
              const next: 0 | 1 | 2 | null = val === 2 ? null : 2;
              handleSaveEval(c.id, { kind: "reg", idx: 1, value: next });
            }}
            disabled={savingId === c.id}
          >
            N/A
          </button>
        </td>
      </>
    );
  }

  return (
    <div className="grid" style={{ gap: 14 }}>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Medición de estándares por visita</h1>
      </motion.div>

      {error && (
        <motion.div
          className="card border-red-200 bg-red-50 text-red-800"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          <b>Error</b>: {error}
        </motion.div>
      )}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr] lg:items-stretch">
        <motion.div
          className="card overflow-hidden flex flex-col h-full min-h-0 lg:max-h-[calc(100vh-80px)]"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h3 className="font-semibold text-slate-800 shrink-0">Visita actual</h3>
          <div className="space-y-3 shrink-0">
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Fecha</span>
              <input
                type="date"
                value={evaluationDate}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
                  setSearchParams(
                    (prev) => {
                      const p = new URLSearchParams(prev);
                      p.set("date", v);
                      return p;
                    },
                    { replace: true }
                  );
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Centro / lugar</span>
              <span className="text-xs text-slate-500 mt-0.5 block">
                Establecimientos DDRISS Guatemala, Área Central.
              </span>
              <select
                value={careLevelId ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  setSearchParams(
                    (prev) => {
                      const p = new URLSearchParams(prev);
                      if (v) p.set("place", v);
                      else p.delete("place");
                      p.delete("sessionKey");
                      return p;
                    },
                    { replace: true }
                  );
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Sin especificar</option>
                {careLevels.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Tipo de registro</span>
              <select
                value={visitKind}
                onChange={(e) => {
                  const v = e.target.value as VisitKind;
                  setSearchParams(
                    (prev) => {
                      const p = new URLSearchParams(prev);
                      p.set("visitType", v);
                      p.set("evaluator", buildEvaluatorLabel(v, evaluatorName));
                      return p;
                    },
                    { replace: true }
                  );
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="medicion">Medición</option>
                <option value="seguimiento">Seguimiento</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Quién evalúa (nombre o equipo)</span>
              <input
                type="text"
                value={evaluatorName}
                onChange={(e) => {
                  const v = e.target.value;
                  setSearchParams(
                    (prev) => {
                      const p = new URLSearchParams(prev);
                      p.set("visitType", visitKind);
                      p.set("evaluator", buildEvaluatorLabel(visitKind, v));
                      return p;
                    },
                    { replace: true }
                  );
                }}
                placeholder="Ej. María Pérez, Equipo calidad…"
                maxLength={200}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <span className="text-xs text-slate-500 mt-0.5 block">
                Misma fecha y centro: use nombres distintos para no mezclar mediciones/seguimientos.
              </span>
            </label>
            <button
              type="button"
              onClick={startNewVisit}
              className="btn btn-primary w-full text-sm"
            >
              Nueva visita
            </button>
          </div>
          <div className="pt-3 border-t border-slate-200 shrink-0">
            <Link to="/mediciones-guardadas" className="btn btn-secondary w-full text-sm">
              Ver mediciones guardadas →
            </Link>
          </div>

          <div className="pt-4 border-t border-slate-200 mt-2 flex-1 min-h-[min(52vh,520px)] flex flex-col overflow-hidden">
            <h3 className="font-semibold text-slate-800 text-sm mb-2 shrink-0">Estándares y secciones</h3>
            <nav className="overflow-y-auto flex-1 min-h-0 overscroll-contain space-y-1.5 pr-1 -mr-1 touch-pan-y">
              {visitData.map((std) => (
                <div key={std.id} className="mb-2 last:mb-0">
                  <button
                    type="button"
                    onClick={() => scrollToBlock(std.id)}
                    className="w-full text-left px-2.5 py-2.5 min-h-[2.75rem] rounded-md bg-sky-100 hover:bg-sky-200 text-sky-800 font-semibold text-sm leading-snug"
                  >
                    {std.name}
                  </button>
                  <div className="mt-1.5 ml-2 pl-2 border-l-2 border-slate-200 space-y-1">
                    {[...new Set(std.criteria.map((c) => c.section_header || "Sin sección"))].map((sec) => (
                      <button
                        key={`${std.id}-${sec}`}
                        type="button"
                        onClick={() => scrollToBlock(`${std.id}-${sec}`)}
                        className="w-full text-left px-2.5 py-2 min-h-[2.5rem] rounded text-slate-600 hover:bg-slate-100 hover:text-slate-800 text-sm leading-snug block"
                      >
                        {sec}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </motion.div>

        <motion.div
          className="card overflow-hidden p-0 flex flex-col lg:max-h-[calc(100vh-80px)] min-h-0"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="px-4 py-3 flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 shrink-0">
            <h3 className="font-semibold text-slate-800">
              {evaluationDate}
              {careLevels.find((c) => c.id === careLevelId)?.name && (
                <span className="text-slate-500 font-normal"> · {careLevels.find((c) => c.id === careLevelId)?.name}</span>
              )}
            </h3>
            {displayTotal > 0 && (
              <span className="text-sm text-slate-500">
                {filledSlots} / {totalSlots} criterios de evaluación calificados ({pct}%)
              </span>
            )}
          </div>

          {loading ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner size="md" text="Cargando..." />
            </div>
          ) : visitData.length === 0 ? (
            <p className="muted text-center py-8 px-4">
              No hay estándares configurados o no hay datos para esta visita.
            </p>
          ) : (
            <div ref={mainScrollRef} className="overflow-auto flex-1 p-4 space-y-6">
              {visitData.map((standard) => {
                const crits = standard.criteria;
                const bySection = new Map<string, VisitCriterion[]>();
                crits.forEach((c) => {
                  const sec = c.section_header || "Sin sección";
                  if (!bySection.has(sec)) bySection.set(sec, []);
                  bySection.get(sec)!.push(c);
                });

                return (
                  <div
                    key={standard.id}
                    ref={(el) => { blockRefs.current[standard.id] = el; }}
                    data-block={standard.id}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-panel"
                  >
                    <div className="bg-sky-600 text-white px-4 py-2 font-bold text-sm uppercase">
                      {standard.name}
                    </div>
                    <div className="divide-y divide-slate-200">
                      {Array.from(bySection.entries()).map(([section, sectionCrits]) => {
                        const rows =
                          standard.code === "EXTRAMUROS"
                            ? sortExtramurosCriteriaByEstandar(sectionCrits)
                            : sectionCrits;
                        const medioSpans: number[] = [];
                        for (let i = 0; i < rows.length; i++) {
                          const m = rows[i].medio_verificacion ?? "";
                          let span = 1;
                          for (let j = i + 1; j < rows.length && (rows[j].medio_verificacion ?? "") === m; j++) span++;
                          medioSpans.push(span);
                        }
                        const getEstandar = (c: VisitCriterion) => c.estandar || c.section_header || section;
                        const estandarSpans: number[] = [];
                        const noWithinEstandar: number[] = [];
                        for (let i = 0; i < rows.length; i++) {
                          const e = getEstandar(rows[i]);
                          let span = 1;
                          for (let j = i + 1; j < rows.length && getEstandar(rows[j]) === e; j++) span++;
                          estandarSpans.push(span);
                          let n = 1;
                          for (let j = 0; j < i; j++) if (getEstandar(rows[j]) === e) n++;
                          noWithinEstandar.push(n);
                        }
                        const sectionId = `${standard.id}-${section}`;
                        const useExtramurosSixCol =
                          standard.code === "EXTRAMUROS" && EXTRAMUROS_DUAL_SECTIONS.has(section);
                        // En el Excel oficial de “LABORATORIO” hay dos bloques de evaluación
                        // (Observación y Registros) para los mismos criterios.
                        const useLabDual = standard.code === "LAB";
                        // EMB: Observación a la izquierda y Registros a la derecha; obs solo si el medio lo indica.
                        const useEmbDual = standard.code === "EMB";
                        const usePartoDual = standard.code === "PARTO";
                        const usePuerpDual = standard.code === "PUERP";
                        const useNeonCeDual = standard.code === "NEON_CE";
                        const useLact5Dual = standard.code === "LACT_5";
                        /** Atención y cortesía / pertinencia cultural (CORT_CULT): tabla obs/reg; varias filas solo observación. */
                        const useCortCultDual = standard.code === "CORT_CULT";
                        const useLabOrEmbPartoDual =
                          useLabDual ||
                          useEmbDual ||
                          usePartoDual ||
                          usePuerpDual ||
                          useNeonCeDual ||
                          useLact5Dual ||
                          useExtramurosSixCol ||
                          useCortCultDual;
                        const useBiosegYesNo = standard.code === "BIOSEG";
                        const useInfraYesNo = standard.code === "INFRA";
                        const useYesNoPairEval = useBiosegYesNo || useInfraYesNo;
                        return (
                          <div
                            key={sectionId}
                            ref={(el) => { blockRefs.current[sectionId] = el; }}
                            data-block={sectionId}
                          >
                            {!(useLabDual && section === "Sin sección") && (
                              <div className="bg-slate-100 px-3 py-2 font-semibold text-slate-700 text-sm">
                                {section}
                              </div>
                            )}
                            <div className="overflow-x-auto">
                              <table
                                className="w-full border-collapse text-sm border border-sky-600"
                                style={{
                                  minWidth: useLabOrEmbPartoDual ? 1120 : useYesNoPairEval ? 680 : 760,
                                }}
                              >
                                <thead>
                                  {useLabOrEmbPartoDual ? (
                                    <>
                                      {embeddedSessionBarSectionId === sectionId && (
                                        <tr className="bg-[#f0ebe3]">
                                          <th
                                            colSpan={11}
                                            className="border border-slate-300 px-2 py-2 text-left align-middle"
                                          >
                                            <div className="flex flex-wrap items-center gap-2">
                                              <button
                                                type="button"
                                                onClick={() => setSessionBarCollapsed((v) => !v)}
                                                className="shrink-0 rounded border border-slate-300 bg-panel px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                                                aria-expanded={!sessionBarCollapsed}
                                                title={sessionBarCollapsed ? "Mostrar acciones" : "Ocultar acciones"}
                                              >
                                                {sessionBarCollapsed ? "▶" : "▼"}
                                              </button>
                                              {!sessionBarCollapsed && (
                                                <>
                                                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                                                    Medición / seguimiento
                                                  </span>
                                                  <button
                                                    type="button"
                                                    disabled={creatingSessionKind !== null}
                                                    onClick={() => handleAddEvaluationSpace("medicion")}
                                                    className="rounded border border-sky-500 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                                                  >
                                                    {creatingSessionKind === "medicion" ? "…" : "+ Medición"}
                                                  </button>
                                                  <button
                                                    type="button"
                                                    disabled={creatingSessionKind !== null}
                                                    onClick={() => handleAddEvaluationSpace("seguimiento")}
                                                    className="rounded border border-amber-600 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                                  >
                                                    {creatingSessionKind === "seguimiento" ? "…" : "+ Seguimiento"}
                                                  </button>
                                                </>
                                              )}
                                              <div className="flex flex-wrap items-center gap-1 min-w-0">
                                                {evaluationSessions.map((s) => {
                                                  const peers = evaluationSessions.filter((x) => x.kind === s.kind);
                                                  const idx =
                                                    peers.findIndex((x) => x.session_key === s.session_key) + 1;
                                                  const shortLabel = (s.kind === "medicion" ? "M" : "S") + idx;
                                                  const active = uiActiveSessionKey === s.session_key;
                                                  return (
                                                    <button
                                                      key={s.session_key}
                                                      type="button"
                                                      title={s.title}
                                                      onClick={() => selectEvaluationSpace(s.session_key)}
                                                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border text-[10px] font-bold leading-none shadow-sm transition ${
                                                        active
                                                          ? "border-sky-600 bg-panel text-sky-900 ring-2 ring-sky-500"
                                                          : "border-slate-300 bg-panel text-slate-700 hover:bg-slate-50"
                                                      }`}
                                                    >
                                                      {shortLabel}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          </th>
                                        </tr>
                                      )}
                                      <tr className="bg-slate-200">
                                        <th className="border-2 border-sky-600 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 180 }}>Estándar</th>
                                        <th className="border border-slate-300 px-1 py-1 text-center font-bold w-8">No.</th>
                                        <th className="border border-slate-300 px-2 py-1 text-left font-bold uppercase">Criterio</th>
                                        <th className="border border-slate-300 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 100 }}>Medios de verificación</th>
                                        <th colSpan={6} className="border border-slate-300 px-1 py-0.5 text-center font-bold uppercase text-[10px] leading-tight tracking-wide">
                                          Criterios de evaluación
                                        </th>
                                        <th rowSpan={3} className="border border-slate-300 px-2 py-1 text-center font-bold uppercase align-middle" style={{ minWidth: 100 }}>Hallazgos</th>
                                      </tr>
                                      <tr className="bg-slate-200">
                                        <th colSpan={4} className="border border-slate-300" />
                                        <th colSpan={3} className="border border-slate-300 px-0.5 py-0.5 text-center font-bold bg-sky-100 text-sky-900 text-[10px] leading-tight">
                                          Observación
                                        </th>
                                        <th colSpan={3} className="border border-slate-300 px-0.5 py-0.5 text-center font-bold bg-amber-100 text-amber-900 text-[10px] leading-tight">
                                          Registros
                                        </th>
                                      </tr>
                                      <tr className="bg-slate-100">
                                        <th colSpan={4} className="border border-slate-300" />
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] bg-sky-50">1</th>
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] bg-sky-50">2</th>
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] bg-sky-50">3</th>
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] bg-amber-50">1</th>
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] bg-amber-50">2</th>
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] bg-amber-50">3</th>
                                      </tr>
                                    </>
                                  ) : useYesNoPairEval ? (
                                    <>
                                      <tr className="bg-slate-200">
                                        <th className="border-2 border-sky-600 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 180 }}>Estándar</th>
                                        <th className="border border-slate-300 px-1 py-1 text-center font-bold w-8">No.</th>
                                        <th className="border border-slate-300 px-2 py-1 text-left font-bold uppercase">Criterio</th>
                                        <th className="border border-slate-300 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 100 }}>Medios de verificación</th>
                                        <th colSpan={3} className="border border-slate-300 px-0.5 py-0.5 text-center font-bold bg-sky-100 text-sky-900 text-[10px] leading-tight">
                                          Criterios de evaluación
                                        </th>
                                        <th className="border border-slate-300 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 100 }}>Hallazgos</th>
                                      </tr>
                                      <tr className="bg-slate-100">
                                        <th colSpan={4} className="border border-slate-300" />
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-12 text-[10px] bg-sky-50">Sí</th>
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-12 text-[10px] bg-sky-50">No</th>
                                        <th className="border border-slate-300 px-0.5 py-px font-semibold w-[3.25rem] text-[10px] bg-sky-50">N/A</th>
                                        <th className="border border-slate-300" />
                                      </tr>
                                    </>
                                  ) : (
                                    <>
                                      <tr className="bg-slate-200">
                                        <th className="border-2 border-sky-600 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 180 }}>Estándar</th>
                                        <th className="border border-slate-300 px-1 py-1 text-center font-bold w-8">No.</th>
                                        <th className="border border-slate-300 px-2 py-1 text-left font-bold uppercase">Criterio</th>
                                        <th className="border border-slate-300 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 100 }}>Medios de verificación</th>
                                        <th
                                          colSpan={3}
                                          className={`border border-slate-300 px-0.5 py-0.5 text-center font-bold text-[10px] leading-tight ${
                                            observationEvalColumns(standard.code) ? "bg-sky-100 text-sky-900" : ""
                                          }`}
                                        >
                                          {observationEvalColumns(standard.code) ? "Observación" : "Registro"}
                                        </th>
                                        <th className="border border-slate-300 px-2 py-1 text-center font-bold uppercase" style={{ minWidth: 100 }}>Hallazgos</th>
                                      </tr>
                                      <tr className="bg-slate-100">
                                        <th colSpan={4} className="border border-slate-300" />
                                        <th
                                          className={`border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] ${
                                            observationEvalColumns(standard.code) ? "bg-sky-50" : ""
                                          }`}
                                        >
                                          1
                                        </th>
                                        <th
                                          className={`border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] ${
                                            observationEvalColumns(standard.code) ? "bg-sky-50" : ""
                                          }`}
                                        >
                                          2
                                        </th>
                                        <th
                                          className={`border border-slate-300 px-0.5 py-px font-semibold w-10 text-[10px] ${
                                            observationEvalColumns(standard.code) ? "bg-sky-50" : ""
                                          }`}
                                        >
                                          3
                                        </th>
                                        <th className="border border-slate-300" />
                                      </tr>
                                    </>
                                  )}
                                </thead>
                                <tbody>
                                  {rows.map((c, idx) => (
                                    <tr key={c.id} className={idx % 2 === 0 ? "bg-panel" : "bg-slate-50/50"}>
                                      {idx === 0 || getEstandar(rows[idx - 1]) !== getEstandar(c) ? (
                                        <td
                                          rowSpan={estandarSpans[idx]}
                                          className="border-2 border-sky-600 border-r border-slate-300 px-2 py-2 align-middle text-center text-slate-700 text-xs"
                                        >
                                          {getEstandar(c)}
                                        </td>
                                      ) : null}
                                      <td className="border border-slate-300 px-1 py-1 text-center align-middle">
                                        {noWithinEstandar[idx]}
                                      </td>
                                      <td className="border border-slate-300 px-2 py-1 align-middle text-slate-800">
                                        {c.name}
                                      </td>
                                      {idx === 0 || (rows[idx - 1].medio_verificacion ?? "") !== (c.medio_verificacion ?? "") ? (
                                        <td
                                          rowSpan={medioSpans[idx]}
                                          className="border border-slate-300 px-2 py-1 align-middle text-slate-600 text-xs"
                                        >
                                          {c.medio_verificacion || "—"}
                                        </td>
                                      ) : null}
                                      {useLabDual ? (
                                        (() => {
                                          const lm = labEvalModeById.get(c.id) ?? "dual";
                                          return (
                                            <>
                                              {lm === "single_pair" ? (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <td
                                                    colSpan={2}
                                                    className="border border-slate-300 bg-sky-50/40 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Para este criterio (laboratorio) solo se usa la primera columna de observación."
                                                  >
                                                    —
                                                  </td>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <td
                                                    colSpan={2}
                                                    className="border border-slate-300 bg-amber-50/40 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Para este criterio (laboratorio) solo se usa la primera columna de registro."
                                                  >
                                                    —
                                                  </td>
                                                </>
                                              ) : lm === "reg_only" ? (
                                                <>
                                                  <td
                                                    colSpan={3}
                                                    className="border border-slate-300 bg-slate-100/90 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Solo registro documental para este criterio (laboratorio)."
                                                  >
                                                    —
                                                  </td>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              ) : lm === "obs_only" ? (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                  <td
                                                    colSpan={3}
                                                    className="border border-slate-300 bg-amber-50/50 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Solo observación para este criterio (laboratorio)."
                                                  >
                                                    —
                                                  </td>
                                                </>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              )}
                                            </>
                                          );
                                        })()
                                      ) : useCortCultDual ? (
                                        (() => {
                                          const cm = cortCultEvalModeById.get(c.id) ?? "dual";
                                          return (
                                            <>
                                              {cm === "single_pair" ? (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <td
                                                    colSpan={2}
                                                    className="border border-slate-300 bg-sky-50/40 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Para este criterio (cortesía / pertinencia cultural) solo se usa la primera columna de observación."
                                                  >
                                                    —
                                                  </td>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <td
                                                    colSpan={2}
                                                    className="border border-slate-300 bg-amber-50/40 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Para este criterio (cortesía / pertinencia cultural) solo se usa la primera columna de registro."
                                                  >
                                                    —
                                                  </td>
                                                </>
                                              ) : cm === "reg_only" ? (
                                                <>
                                                  <td
                                                    colSpan={3}
                                                    className="border border-slate-300 bg-slate-100/90 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Solo registro documental para este criterio (cortesía / pertinencia cultural)."
                                                  >
                                                    —
                                                  </td>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              ) : cm === "obs_only" ? (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                  <td
                                                    colSpan={3}
                                                    className="border border-slate-300 bg-amber-50/50 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Solo observación para este criterio (cortesía / pertinencia cultural)."
                                                  >
                                                    —
                                                  </td>
                                                </>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              )}
                                            </>
                                          );
                                        })()
                                      ) : useExtramurosSixCol ? (
                                        (() => {
                                          const xm = extramurosEvalModeById.get(c.id) ?? "dual";
                                          return (
                                            <>
                                              {xm === "single_pair" ? (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <td
                                                    colSpan={2}
                                                    className="border border-slate-300 bg-sky-50/40 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Para este criterio (extramuros) solo se usa la primera columna de observación."
                                                  >
                                                    —
                                                  </td>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <td
                                                    colSpan={2}
                                                    className="border border-slate-300 bg-amber-50/40 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Para este criterio (extramuros) solo se usa la primera columna de registro."
                                                  >
                                                    —
                                                  </td>
                                                </>
                                              ) : xm === "reg_only" ? (
                                                <>
                                                  <td
                                                    colSpan={3}
                                                    className="border border-slate-300 bg-slate-100/90 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Solo registro documental para este criterio (extramuros)."
                                                  >
                                                    —
                                                  </td>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              ) : xm === "obs_only" ? (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                  <td
                                                    colSpan={3}
                                                    className="border border-slate-300 bg-amber-50/50 text-center align-middle text-xs text-slate-500 px-2"
                                                    title="Solo observación para este criterio (extramuros)."
                                                  >
                                                    —
                                                  </td>
                                                </>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              )}
                                            </>
                                          );
                                        })()
                                      ) : usePuerpDual ? (
                                        (() => {
                                          const pm = puerpEvalModeById.get(c.id) ?? "dual";
                                          return (
                                            <>
                                              {pm === "reg_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-slate-100/90 text-center align-middle text-xs text-slate-500 px-2"
                                                  title="Solo registro documental para este criterio (puerperio ambulatorio)."
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                </>
                                              )}
                                              {pm === "obs_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-amber-50/50 text-center align-middle text-xs text-slate-500 px-2"
                                                  title="Solo observación para este criterio (puerperio ambulatorio)."
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              )}
                                            </>
                                          );
                                        })()
                                      ) : useNeonCeDual || useLact5Dual ? (
                                        (() => {
                                          const nm = useLact5Dual
                                            ? (lact5EvalModeById.get(c.id) ?? "dual")
                                            : (neonCeEvalModeById.get(c.id) ?? "dual");
                                          return (
                                            <>
                                              {nm === "reg_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-slate-100/90 text-center align-middle text-xs text-slate-500 px-2"
                                                  title={
                                                    useLact5Dual
                                                      ? "Solo registro documental para este criterio (niños 29 días a menores de 5 años)."
                                                      : "Solo registro documental para este criterio (neonatal en consulta externa)."
                                                  }
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                </>
                                              )}
                                              {nm === "obs_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-amber-50/50 text-center align-middle text-xs text-slate-500 px-2"
                                                  title={
                                                    useLact5Dual
                                                      ? "Solo observación para este criterio (niños 29 días a menores de 5 años)."
                                                      : "Solo observación para este criterio (neonatal en consulta externa)."
                                                  }
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              )}
                                            </>
                                          );
                                        })()
                                      ) : useEmbDual ? (
                                        (() => {
                                          const embMode = embRowEvalMode(c);
                                          return (
                                            <>
                                              {embMode === "reg_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-slate-100/90 text-center align-middle text-xs text-slate-500 px-2"
                                                  title="Este medio de verificación no incluye observación; califique solo registro documental (columnas a la derecha)."
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                </>
                                              )}
                                              {embMode === "obs_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-amber-50/50 text-center align-middle text-xs text-slate-500 px-2"
                                                  title="Este criterio se califica solo con observación (columnas a la izquierda)."
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              )}
                                            </>
                                          );
                                        })()
                                      ) : usePartoDual ? (
                                        (() => {
                                          const pm = partoEvalModeById.get(c.id) ?? "dual";
                                          return (
                                            <>
                                              {pm === "reg_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-slate-100/90 text-center align-middle text-xs text-slate-500 px-2"
                                                  title="Solo registro documental para este criterio (parto)."
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="obs" idx={1} />
                                                  <EvalCell c={c} kind="obs" idx={2} />
                                                  <EvalCell c={c} kind="obs" idx={3} />
                                                </>
                                              )}
                                              {pm === "obs_only" ? (
                                                <td
                                                  colSpan={3}
                                                  className="border border-slate-300 bg-amber-50/50 text-center align-middle text-xs text-slate-500 px-2"
                                                  title="Solo observación para este criterio (parto)."
                                                >
                                                  —
                                                </td>
                                              ) : (
                                                <>
                                                  <EvalCell c={c} kind="reg" idx={1} />
                                                  <EvalCell c={c} kind="reg" idx={2} />
                                                  <EvalCell c={c} kind="reg" idx={3} />
                                                </>
                                              )}
                                            </>
                                          );
                                        })()
                                      ) : useYesNoPairEval ? (
                                        <BiosegYesNoPair c={c} />
                                      ) : (
                                        <>
                                          <RegOnlyCell c={c} idx={1} observationStyle={observationEvalColumns(standard.code)} />
                                          <RegOnlyCell c={c} idx={2} observationStyle={observationEvalColumns(standard.code)} />
                                          <RegOnlyCell c={c} idx={3} observationStyle={observationEvalColumns(standard.code)} />
                                        </>
                                      )}
                                      <td className="border border-slate-300 p-1 align-middle">
                                        <input
                                          type="text"
                                          value={observationDraft[c.id] ?? c.finding?.observation ?? ""}
                                          onChange={(e) =>
                                            setObservationDraft((prev) => ({ ...prev, [c.id]: e.target.value }))
                                          }
                                          onBlur={(e) => {
                                            const v = e.target.value.trim();
                                            handleSaveObservation(c.id, v);
                                            setObservationDraft((prev) => {
                                              const next = { ...prev };
                                              delete next[c.id];
                                              return next;
                                            });
                                          }}
                                          placeholder="Hallazgos"
                                          className="w-full min-w-[80px] rounded border border-slate-300 px-2 py-1 text-xs"
                                        />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}

/**
 * Añade el campo "estandar" a todos los criterios en standards_from_excel.json
 * según la sección y el contexto del sheet (como en el Excel del ministerio).
 */
const fs = require("fs");
const path = require("path");

const jsonPath = path.join(__dirname, "src", "standards_from_excel.json");
const data = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));

// Mapeo: section -> texto estándar (por sheet cuando aplica)
const estandarBySection = {
  "ADMISIÓN Y REGISTRO": "1. Toda usuaria/o cuenta con admisión y registro completo.",
  "ENCAMAMIENTO": "1. Toda embarazada con trabajo de parto recibe una evaluación integral según normas.",
  "LABOR Y PARTO": "2. Toda usuaria recibe atención durante labor y parto, según normas.", // fallback, PARTO usa sort_order
  "ATENCIÓN INTEGRAL NEONATAL DURANTE EL NACIMIENTO": "1. Todo neonato recibe atención integral durante el nacimiento, según normas.",
  "LAVADO DE MANOS": "1. Lavado de manos según normas de bioseguridad.",
  "LIMPIEZA Y DESCONTAMINACIÓN GENERAL": "2. Limpieza y descontaminación general, según normas.",
  "LIMPIEZA Y DESCONTAMINACIÓN DE INSTRUMENTOS Y EQUIPO": "3. Limpieza y descontaminación de instrumentos y equipo, según normas.",
  "ESTERILIZACIÓN": "4. Esterilización de materiales, según normas.",
  "USO DE EQUIPO DE PROTECCIÓN PERSONAL": "5. Uso de equipo de protección personal, según normas.",
  "MANEJO, TRASLADO Y LAVADO DE ROPA": "6. Manejo, traslado y lavado de ropa, según normas.",
  "MANEJO TRASLADO Y LAVADO DE ROPA": "6. Manejo, traslado y lavado de ropa, según normas.",
  "MANEJO DE DESECHOS": "7. Manejo de desechos, según normas.",
};

// Por sheet: ajustar texto según contexto (embarazada, puérpera, neonato, niño)
function getEstandar(criterion, sheetCode, section) {
  const sec = section || "Sin sección";

  if (sheetCode === "DENGUE" && criterion.estandar) {
    return criterion.estandar;
  }

  if (sheetCode === "EXTRAMUROS" && criterion.estandar) {
    return criterion.estandar;
  }

  // EMB (Atención Prenatal) - estructura según imagen oficial: 6 estándares
  if (sheetCode === "EMB") {
    if (sec === "ATENCIÓN PRENATAL EN PRECONSULTA") return "1. Toda embarazada recibe evaluación inicial, según normas.";
    if (sec === "ATENCIÓN EN CONSULTA") {
      const so = criterion.sort_order;
      if (so >= 6 && so <= 24) return "2. Toda embarazada recibe atención prenatal, según normas.";
      if (so >= 25 && so <= 35) return "3. Toda embarazada recibe orientación y/o consejería sobre acciones preventivas, según normas.";
    }
    if (sec === "ATENCIÓN EN POST-CONSULTA") {
      const so = criterion.sort_order;
      if (so >= 36 && so <= 41) return "4. Toda embarazada recibe tratamiento prescrito y orientación farmacoterapéutica.";
      if (so >= 42 && so <= 48) return "5. Toda embarazada recibe suplementación, según normas.";
      if (so >= 49 && so <= 51) return "6. A toda embarazada se le administra biológico según esquema de vacunación.";
    }
  }

  // PARTO (Labor y Parto) - 5 estándares según norma oficial
  if (sheetCode === "PARTO" && sec === "LABOR Y PARTO") {
    const so = criterion.sort_order;
    if (so >= 9 && so <= 14) return "2. A toda embarazada con trabajo de parto se le debe llenar el partograma.";
    if (so >= 15 && so <= 18) return "3. Toma decisiones en base a desviaciones del partograma.";
    if (so >= 19 && so <= 22) return "4. Se realiza Manejo Activo de la Tercera Etapa del Parto (MATEP).";
    if (so >= 23 && so <= 30) return "5. Toda mujer en el puerperio inmediato recibe atención y monitoreo de signos de peligro según normas.";
  }

  // PUERP (Puerperio Ambulatorio) - 6 estándares según imágenes oficiales
  if (sheetCode === "PUERP") {
    if (sec === "ATENCIÓN EN PRECONSULTA") return "1. Toda mujer recibe evaluación inicial, según normas.";
    if (sec === "ATENCIÓN EN CONSULTA") {
      const so = criterion.sort_order;
      if (so >= 6 && so <= 17) return "2. A toda mujer se le realiza control del puerperio según normas.";
      if (so >= 18 && so <= 25) return "3. Toda mujer recibe orientación sobre acciones preventivas, según normas.";
    }
    if (sec === "ATENCIÓN EN POST-CONSULTA") {
      const so = criterion.sort_order;
      if (so >= 26 && so <= 31) return "4. Toda mujer recibe tratamiento prescrito y orientación farmacoterapéutica.";
      if (so >= 32 && so <= 38) return "5. Toda mujer recibe suplementación, según normas.";
      if (so >= 39 && so <= 41) return "6. A toda mujer se le administra biológico según esquema de vacunación.";
    }
  }

  // NEON_CE (Neonato en consulta externa): 1 preconsulta; 2 y 3 en consulta (9+9 criterios); 4 post (6)
  if (sheetCode === "NEON_CE") {
    if (sec === "ATENCIÓN EN PRECONSULTA") {
      return "1. Todo neonato recibe evaluación inicial, según normas (a los 7 y a los 28 días de vida).";
    }
    if (sec === "ATENCIÓN EN CONSULTA") {
      const so = criterion.sort_order;
      const std2 = "2. Todo neonato recibe atención integral, según normas.";
      const std3 =
        "3. Toda madre o responsable del neonato recibe orientación sobre acciones preventivas según normas.";
      if (so >= 16 && so <= 24) return std3;
      if (so >= 7 && so <= 15) return std2;
    }
    if (sec === "ATENCIÓN EN POST-CONSULTA") {
      return "4. Toda madre o responsable del neonato recibe tratamiento prescrito y orientación farmacoterapéutica.";
    }
  }

  // LACT_5: post std 5 (39-45, incluye cierre post-fármacos); std 6 (46-48), 3 criterios vacunación/registro
  if (sheetCode === "LACT_5") {
    if (sec === "ATENCIÓN EN PRECONSULTA") {
      const so = criterion.sort_order;
      if (so >= 1 && so <= 5) return "1. Toda niña/o recibe evaluación inicial, según normas.";
      if (so >= 6 && so <= 16) return "2. A toda niña/o se le realiza monitoreo de crecimiento, según normas.";
    }
    if (sec === "ATENCIÓN EN CONSULTA") {
      const so = criterion.sort_order;
      const std3 =
        "3. Toda niña/o de 29 días a menores de 5 años recibe atención integral, según normas.";
      const std4 =
        "4. Toda madre o responsable de la niña/o recibe orientación sobre acciones preventivas según normas.";
      if (so >= 17 && so <= 27) return std3;
      if (so >= 28 && so <= 38) return std4;
    }
    if (sec === "ATENCIÓN EN POST-CONSULTA") {
      const so = criterion.sort_order;
      const std5 =
        "5. Toda madre o responsable de la niña/o recibe tratamiento prescrito y orientación farmacoterapéutica.";
      const std6 = "6. A toda niña/o se le administra biológico según esquema de vacunación.";
      if (so >= 39 && so <= 45) return std5;
      if (so >= 46 && so <= 48) return std6;
    }
  }

  // CORT_CULT: criterios 1–8 = cortesía; 9–13 = pertinencia cultural (texto oficial ministerial)
  if (sheetCode === "CORT_CULT") {
    const so = criterion.sort_order;
    if (so >= 1 && so <= 8) {
      return "1. Toda usuaria/o es atendida/o con normas de cortesía.";
    }
    if (so >= 9 && so <= 13) {
      return "2. Toda usuaria/o es atendida/o con pertinencia cultural, según normas.";
    }
  }

  if (estandarBySection[sec]) return estandarBySection[sec];
  // LABORATORIO: 4 estándares oficiales, segmentados por sort_order (como en el Excel ministerial).
  // Criterios:
  // 1-9  -> Estándar 1
  // 10-16 -> Estándar 2
  // 17-20 -> Estándar 3
  // 21-23 -> Estándar 4
  if (sheetCode === "LAB" && (!section || sec === "Sin sección")) {
    const so = criterion.sort_order;
    if (so >= 1 && so <= 9) {
      return "1. El laboratorio dispone de pruebas de laboratorio básicas para la atención materno neonatal e infantil según normas.";
    }
    if (so >= 10 && so <= 15) {
      return "2. A toda usuaria/o se le toma muestras aplicando la técnica correcta.";
    }
    if (so >= 16 && so <= 20) {
      return "3. Todas las muestras se procesan de acuerdo a la procedencia técnica.";
    }
    if (so >= 21 && so <= 23) {
      return "4. El laboratorio garantiza la calidad de sus resultados.";
    }
  }
  if (sheetCode === "INFRA" && (!section || sec === "Sin sección")) {
    return "1. El establecimiento de salud cuenta con infraestructura segura para brindar una atención a la población.";
  }

  return sec;
}

for (const [code, item] of Object.entries(data)) {
  if (!item.criteria) continue;
  for (const c of item.criteria) {
    const sec = c.section || null;
    c.estandar = getEstandar(c, code, sec);
  }
}

fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2), "utf-8");
console.log("Listo. Campo estandar añadido a todos los criterios.");
console.log("Ejecuta: node reset-excel-sync.js y reinicia el servidor para cargar los cambios.");

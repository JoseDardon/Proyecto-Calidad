/**
 * Genera EXTRAMUROS: 76 criterios del Excel, cada uno con estandar = texto oficial (1 de 10).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..", "src", "standards_from_excel.json");

const E = {
  p1: "1. El proveedor de salud registra y coordina la atención prenatal a nivel comunitario.",
  p2: "2. Toda embarazada con factores de riesgo recibe orientación sobre acciones preventivas del control prenatal durante la visita domiciliaria.",
  p3: "3. Toda embarazada con signos y síntomas de peligro es referida a un servicio de mayor capacidad resolutiva.",
  u1: "1. A toda puérpera se le realiza visita domiciliaria de control y seguimiento.",
  u2: "2. Toda puérpera recibe orientación sobre acciones preventivas durante la visita domiciliaria.",
  n1: "1. A todo neonato se le realiza visita domiciliaria de control y seguimiento.",
  n2: "2. Toda madre o responsable del neonato recibe orientación sobre acciones preventivas durante la visita domiciliaria.",
  i1: "1. El proveedor de salud registra toda niña/o a nivel comunitario.",
  i2: "2. A toda niña/o con factores de riesgo se le realiza visita domiciliaria de control y seguimiento.",
  i3: "3. Toda madre o responsable de la niña/o recibe orientación sobre acciones de prevención durante la visita domiciliaria.",
};

/** Por índice 0..19 prenatal → clave E.p* (p2 = criterios 7–16 orientación; p3 = criterios 17–20 acciones/referencia/seguimiento) */
const prenatalEstandar = [
  "p1",
  "p1",
  "p1",
  "p1",
  "p1",
  "p1",
  "p2",
  "p2",
  "p2",
  "p2",
  "p2",
  "p2",
  "p2",
  "p2",
  "p2",
  "p2",
  "p3",
  "p3",
  "p3",
  "p3",
];

/** índices 20..36 puérpero → u1 = 7 criterios visita/seguimiento; u2 = 10 criterios orientación (norma extramuros) */
const puerpEstandar = [
  "u1",
  "u1",
  "u1",
  "u1",
  "u1",
  "u1",
  "u1",
  "u2",
  "u2",
  "u2",
  "u2",
  "u2",
  "u2",
  "u2",
  "u2",
  "u2",
  "u2",
];

/** índices 37..52 neonato → n1 = 7 criterios visita/seguimiento; n2 = 9 criterios orientación (norma extramuros) */
const neonatoEstandar = [
  "n1",
  "n1",
  "n1",
  "n1",
  "n1",
  "n1",
  "n1",
  "n2",
  "n2",
  "n2",
  "n2",
  "n2",
  "n2",
  "n2",
  "n2",
  "n2",
];

/** índices 53..75 niños 29d–<5a → i1: 2; i2: 8 visita/riesgo; i3: 13 orientación (norma extramuros) */
const ninosEstandar = [
  "i1",
  "i1",
  "i2",
  "i2",
  "i2",
  "i2",
  "i2",
  "i2",
  "i2",
  "i2",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
  "i3",
];

const rows = [
  ["ATENCIÓN PRENATAL", "Censo de embarazadas actualizado.", "Censo"],
  ["ATENCIÓN PRENATAL", "Croquis actualizado.", "Croquis"],
  ["ATENCIÓN PRENATAL", "Mapeo de embarazadas.", "Mapa"],
  ["ATENCIÓN PRENATAL", "Mapeo de comadronas.", "Observación"],
  ["ATENCIÓN PRENATAL", "Plan de capacitación para comadronas.", "Conocimientos"],
  ["ATENCIÓN PRENATAL", "Coordina seguimiento de planes de emergencia (parto, familiar y comunitario) con comadrona.", "Conocimiento"],
  ["ATENCIÓN PRENATAL", "Importancia de asistir a los cuatro controles pre-natales.", "Observación"],
  ["ATENCIÓN PRENATAL", "Signos y síntomas de peligro durante el embarazo.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN PRENATAL", "Prevención de cáncer cérvico uterino.", "Observación"],
  ["ATENCIÓN PRENATAL", "Alimentación saludable y actividad fisica durante el embarazo.", "Observación"],
  ["ATENCIÓN PRENATAL", "Importancia de la suplementación con micronutrientes.", "Observación"],
  ["ATENCIÓN PRENATAL", "Plan de emergencia familiar", "Observación"],
  ["ATENCIÓN PRENATAL", "Plan de emergencia comunitario.", "Observación"],
  ["ATENCIÓN PRENATAL", "Lactancia materna exclusiva.", "Observación"],
  ["ATENCIÓN PRENATAL", "Planificación familiar.", "Observación"],
  ["ATENCIÓN PRENATAL", "Prácticas de higiene incluyendo lavado de manos.", "Observación"],
  ["ATENCIÓN PRENATAL", "Activa plan de emergencia familiar.", "Plan familiar y Entrevista a usuaria"],
  ["ATENCIÓN PRENATAL", "Activa plan de emergencia comunitario.", "Plan comunitario y Entrevista a usuaria"],
  ["ATENCIÓN PRENATAL", "Realiza llenado de boleta de referencia.", "Referencia y Ficha Clínica"],
  ["ATENCIÓN PRENATAL", "Realiza visita domiciliaria para seguimiento de acciones según factor de riesgo identificado.", "Ficha Clínica"],
  ["ATENCIÓN DEL PUERPERIO", "Mapeo de puérperas.", "Croquis"],
  ["ATENCIÓN DEL PUERPERIO", "Realiza visita domiciliaria en (2 a 7 días y de 8 a 42 días).", "Ficha Clínica y Observación"],
  ["ATENCIÓN DEL PUERPERIO", "Identifica y registra signos y síntomas de peligro y refiere a un servicio de mayor capacidad resolutiva.", "Ficha Clínica y Observación"],
  ["ATENCIÓN DEL PUERPERIO", "Activa plan de emergencia familiar.", "Plan familiar"],
  ["ATENCIÓN DEL PUERPERIO", "Activa plan de emergencia comunitario.", "Plan comunitario"],
  ["ATENCIÓN DEL PUERPERIO", "Monitorea el cumplimiento del consumo de alimentación complementaria.", "Ficha Clínica"],
  ["ATENCIÓN DEL PUERPERIO", "Suplementación con micronutrientes. (durante 6 meses posparto)", "Carné y Ficha Clínica"],
  ["ATENCIÓN DEL PUERPERIO", "Signos y síntomas de peligro.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Plan de emergencia familiar.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Plan de emergencia comunitario.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Preparación y alimentación complementaria en periodo de lactancia de la madre e importancia de la suplementación.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Importancia de los controles durante el puerperio", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Lactancia materna exclusiva durante los primeros 6 meses.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Orienta sobre la importancia de la realización de IVAA/Papanicolau después de los 40 días, si no se lo ha realizado.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Métodos de planificación familiar para la usuaria y para la pareja.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Prácticas de higiene incluyendo el lavado de manos.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN DEL PUERPERIO", "Maternidad y paternidad responsable.", "Observación, Ficha Clínica y Entrevista a usuaria"],
  ["ATENCIÓN AL NEONATO", "Mapeo de neonatos, especialmente con factores de riesgo.", "Croquis"],
  ["ATENCIÓN AL NEONATO", "Seguimiento al 3o. y 7o. día. Verifica: Infección local, diarrea, candidiasis oral, cualquier problema de alimentación (2o. día), Bajo Peso al nacer (3o.) Problema de crecimiento (30 días)", "Observación y Ficha Clínica"],
  ["ATENCIÓN AL NEONATO", "Identifica y registra signos y síntomas de peligro y refiere a un servicio de mayor capacidad resolutiva.", "Observación y Ficha Clínica"],
  ["ATENCIÓN AL NEONATO", "Verifica cuidado del cordón umbilical.", "Observación y Ficha Clínica"],
  ["ATENCIÓN AL NEONATO", "Verifica técnicas de amamantamiento.", "Observación"],
  ["ATENCIÓN AL NEONATO", "Verifica administración de vacuna Hepatitis B y BCG.", "Carné de la Niña/o"],
  ["ATENCIÓN AL NEONATO", "Evalúa perímetro braquial en menores de 8 días.", "Observación y Ficha Clínica"],
  ["ATENCIÓN AL NEONATO", "Signos y síntomas de peligro.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Activación del Plan de emergencia familiar.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Activación del Plan de emergencia comunitario.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Lactancia materna exclusiva.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Medidas preventivas de higiene incluyendo lavado de manos y cuidados del cordón umbilical.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Cumplimiento de monitoreo de crecimiento y vigilancia del desarrollo.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Técnicas madre canguro en prematuros (< de 2,500 gr.)", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Monitoreo del crecimiento y vigilancia del desarrollo.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN AL NEONATO", "Cuidados post-vacunación BCG.", "Observación, Ficha Clínica, Registro de visita domiciliaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Poblacion menor de cinco años identificada", "Listado/comunidad y Croquis"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Mapeo de niña/os con desnutrición.", "Mapa"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Identifica y registra signos y síntomas de peligro y refiere a un servicio de mayor capacidad resolutiva.", "Ficha Clínica"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Seguimiento de casos de desnutrición aguda (monitoreo del crecimiento)", "Ficha Clínica y SIGSA 5 DA"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Evalúa circunferencia media del brazo para evaluación de riesgo nutricional y refiere oportunamente.", "Ficha Clínica - Boleta de Referencia"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Verifica lactancia materna exclusiva durante los primeros seis meses.", "Observación, Ficha Clínica y entrevista a usuaria/o"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Verifica lactancia materna continuada hasta los dos años y alimentación complementaria.", "Observación, Ficha Clínica y entrevista a usuaria/o"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Verifica cumplimiento de suplementación con micronutrientes (Vitamina A de 6 meses a menores de 1 año - Entrega Unica- y vitaminas y minerales espolvoreados de 6 meses a menores de 5 años c/6meses)", "Observación, Ficha Clínica y entrevista a usuaria/o"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Verifica esquema de vacunación.", "Observación, Carné de Vacunación"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Verifica entrega de desparasitante", "Ficha Clínica"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Signos y síntomas de peligro. (Según edad)", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Importancia de evaluación del estado nutricional.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Plan de emergencia familiar.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Plan de emergencia comunitario.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Medidas preventivas de higiene incluyendo lavado de manos.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Técnica madre canguro en prematuros (< de 2,500 gr.)", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Desarrollo psicomotor .", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Esquema de vacunación.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Alimentación según estado nutricional.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Preparación de alimento complementario.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Lactancia materna exclusiva.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "Alimentación complementaria si corresponde.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
  ["ATENCIÓN DE NIÑOS DE 29 DIAS Y < DE 5 AÑOS", "10 Reglas de oro.", "Observación, Ficha Clínica, Entrevista a Proveedor/a de Salud y usuaria"],
];

function keyAt(i) {
  if (i < 20) return prenatalEstandar[i];
  if (i < 37) return puerpEstandar[i - 20];
  if (i < 53) return neonatoEstandar[i - 37];
  return ninosEstandar[i - 53];
}

const criteria = rows.map(([section, name, medio], i) => ({
  name,
  medio,
  sort_order: i + 1,
  section,
  estandar: E[keyAt(i)],
}));

const data = JSON.parse(fs.readFileSync(root, "utf8"));
data.EXTRAMUROS.criteria = criteria;
fs.writeFileSync(root, JSON.stringify(data, null, 2), "utf8");
console.log("OK", criteria.length, "criterios EXTRAMUROS");

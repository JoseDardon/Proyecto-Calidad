# -*- coding: utf-8 -*-
"""Exporta estándares y criterios del Excel al formato usado por db.ts.
   Omite hoja CARATULA y TABULACION.
   Uso: python scripts/export_standards_from_excel.py path/to/ESTANDARES.xlsx
"""
import json
import re
import sys
from pathlib import Path

try:
    import openpyxl
except ImportError:
    print("Instala openpyxl: pip install openpyxl")
    sys.exit(1)

SKIP_SHEETS = {"CARATULA", "TABULACION"}

# Mapeo hoja Excel -> código estándar en DB
SHEET_TO_CODE = {
    "ADMISION Y REGISTRO": "ADM_REG",
    "ATENCION PRENATAL": "EMB",
    "ATENCION PARTO": "PARTO",
    "ATENCION DEL PUERPERIO": "PUERP",
    "ATENCION AL NEONATO": "NEON_CE",
    "ATENCION NIÑOS 29 D A MEN 5": "LACT_5",
    "ATENCION NI\x91OS 29 D A MEN 5": "LACT_5",  # encoding variants
    "Atención y Cortesia": "CORT_CULT",
    "Atenci\xf3n y Cortesia": "CORT_CULT",
    "LABORATORIO": "LAB",
    "BIOSEGURIDAD": "BIOSEG",
    "EXTRAMUROS": "EXTRAMUROS",
    "Infraestructura": "INFRA",
}


def clean(s):
    if s is None:
        return ""
    s = str(s).strip()
    s = re.sub(r"\s+", " ", s)
    return s


def is_section_header(a_str, b_val, c_str):
    """Detecta filas que son encabezados de sección (ej. PRECONSULTA, ENCAMAMIENTO, LABOR Y PARTO)"""
    if not a_str or len(a_str) > 100:
        return False
    if c_str and len(c_str) > 10:  # Si hay texto de criterio en C, no es sección
        return False
    if b_val is not None and str(b_val).strip():
        try:
            int(str(b_val).strip())
            return False  # Tiene número de criterio
        except ValueError:
            if str(b_val).strip() not in ("", "No.", "No"):  # No. es header
                return False
    # Excluir headers de tabla y metadatos
    a_upper = a_str.upper()
    if a_upper in ("ESTÁNDAR", "ESTANDAR", "ESTNDAR") or a_upper.startswith("ESTÁNDAR"):
        return False
    if any(x in a_upper for x in ("CRITERIO", "MEDIOS", "DDRISS", "DISTRITO", "SERVICIO", "NOMBRE DE PROVEEDOR", "FECHA", "ESTABLECIMIENTO", "ESTÁNDARES DE CALIDAD", "ESTÁNDARES DE ATENCIÓN")):
        return False
    if "____" in a_str or "_____" in a_str:
        return False
    return True


def extract_criteria_from_sheet(ws):
    """Extrae criterios y secciones: col A=estándar/sección, B=no, C=criterio, D=medio"""
    criteria = []
    current_section = ""
    sort_order = 0
    for row in ws.iter_rows(min_row=1, max_row=ws.max_row, values_only=True):
        if not row or len(row) < 4:
            continue
        a, b, c, d = row[0], row[1], row[2], row[3]
        a_str = clean(a)
        c_str = clean(c)
        d_str = clean(d)
        # Detectar encabezado de sección (ej. ATENCIÓN EN PRECONSULTA, ENCAMAMIENTO)
        if is_section_header(a_str, b, c_str):
            current_section = a_str
            continue
        if not c_str or re.match(r"^CRITERIO|^CRITERIOS|^No\.", c_str, re.I):
            continue
        if re.match(r"^Observaci\xf3n|Observaci\xf3n|Expediente|Registros", c_str, re.I) and len(c_str) < 30:
            continue
        if b is not None and str(b).strip() and c_str:
            sort_order += 1
            medio = d_str if d_str else "Observación"
            criteria.append({
                "name": c_str,
                "medio": medio,
                "sort_order": sort_order,
                "section": current_section if current_section else None
            })
    return criteria


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else r"c:\Users\jrdar\Downloads\ESTANDARES -estrategia atencion integral.xlsx"
    if not Path(path).exists():
        print(f"Archivo no encontrado: {path}")
        sys.exit(1)

    wb = openpyxl.load_workbook(path, read_only=True)
    out = {}
    sheet_order = 0
    for sheet_name in wb.sheetnames:
        if sheet_name.upper() in SKIP_SHEETS or "tabulac" in sheet_name.lower():
            continue
        code = SHEET_TO_CODE.get(sheet_name) or SHEET_TO_CODE.get(
            sheet_name.replace("\x91", "ñ").replace("\xf3", "ó").replace("\xc1", "Á")
        )
        if not code:
            for k, v in SHEET_TO_CODE.items():
                if k.upper() in sheet_name.upper() or sheet_name.upper() in k.upper():
                    code = v
                    break
        if not code:
            code = sheet_name.upper().replace(" ", "_")[:20]
        criteria = extract_criteria_from_sheet(wb[sheet_name])
        if criteria:
            out[code] = {"sheet": sheet_name, "sheet_order": sheet_order, "criteria": criteria}
            sheet_order += 1
    wb.close()

    out_path = Path(__file__).parent.parent / "server" / "src" / "standards_from_excel.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print(f"Exportado a {out_path}")
    for code, data in out.items():
        print(f"  {code}: {len(data['criteria'])} criterios")


if __name__ == "__main__":
    main()

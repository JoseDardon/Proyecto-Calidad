# -*- coding: utf-8 -*-
"""Extrae texto de los PDFs de estándares"""
import os
from pypdf import PdfReader

pdf_dir = r"C:\Users\jrdar\AppData\Roaming\Cursor\User\workspaceStorage\15c5905ed1799e753412121423e93cc9\pdfs"

# Mapeo de UUID a nombre corto
pdfs = [
    ("17e4160d-65b4-45a9-9021-eff89bb21217", "1. Estandares de Atencion Integral Admisión y Registro_0001.pdf"),
    ("369247b6-8664-4ae0-a65b-29eba0ab44a1", "2. Estandares de Atencion Integral Durante el Embarazo_0001.pdf"),
    ("8d7fa160-36aa-469d-acdb-3c63a57699fe", "3. Estandares de Atencion Integral Durante el Parto.pdf"),
    ("c006fe73-2545-48d3-952a-435d097300ee", "4. Estandares de Atenciòn Integral Durante el Puerperio Ambulatorio_0001.pdf"),
    ("481a5d0c-774a-4623-a917-a5b5c2409321", "5. Estandares de Atencion Integral Neonatal, en Consulta Externa_0001.pdf"),
    ("0812bb83-f115-492b-994f-b4e24d54c35a", "6. Estandares de Atencion Integral a niños lactantes de 29 dìas a menores de 05 años_0001.pdf"),
    ("5af42840-c06b-4659-bb22-e6599995faa8", "7. Atencion con Normas de Cortesia y Pertinencia Cultural.pdf"),
    ("4cdc6fa2-d28d-4477-8fab-e7e3f6de1bb9", "8. Estandares de Laboratorio.pdf"),
    ("d9b3489f-516e-4761-a58f-a486cf70a415", "9. Estandares de Bioseguridad.pdf"),
    ("f56bbb00-50d1-4271-92e4-1e5068c1f50a", "10. Estandares de Infraestructura.pdf"),
]

for uuid, fname in pdfs:
    path = os.path.join(pdf_dir, uuid, fname)
    print(f"\n{'='*60}\nARCHIVO: {fname}\n{'='*60}")
    if os.path.exists(path):
        try:
            reader = PdfReader(path)
            for i, page in enumerate(reader.pages):
                text = page.extract_text()
                if text:
                    print(f"\n--- Página {i+1} ---\n{text[:4000]}")
                else:
                    print(f"\n--- Página {i+1} (sin texto extraíble) ---")
        except Exception as e:
            print(f"Error: {e}")
    else:
        print(f"NO ENCONTRADO: {path}")

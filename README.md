# Panel Electrónico • Ministerio de Salud (Calidad) — MVP

Este proyecto es un **panel web** (frontend + API) para el **Departamento de Calidad**.

Alineado a la **Estrategia Nacional de Salud Digital 2022-2032** y a la Dirección General de Regulación, Vigilancia y Control de la Salud.

**Funcionalidades:**

- **Monitoreo en tiempo real**: Dashboard con indicadores de calidad asistencial y gerencial, gráficos y alertas tempranas.
- **Tableros temáticos**: Filtro por categoría (infecciones respiratorias, dengue, cobertura de inmunizaciones, satisfacción del usuario). Incluye vista “termómetro de salud” para satisfacción.
- **Programación y planificación**: Metas por indicador y nivel de atención; umbrales para alertas tempranas (por debajo / por encima). Programación de auditorías y supervisiones a los tres niveles de atención (centros de salud, hospitales).
- **Control y regulación**: Vigilancia de la calidad; registro de incidencias y no conformidades.
- **Digitalización de procesos**: Lecturas de indicadores, reportes desde el panel (sustitución de reportes manuales).

**Tecnología:**

- Login con **JWT**; roles: **admin**, **calidad**, **lectura**
- Base de datos local **SQLite** (archivo `server/data.db`)
- Tres niveles de atención precargados: Nivel I (centros de salud), Nivel II (hospitales regionales), Nivel III (hospitales nacionales)

## Requisitos
- Node.js + npm

## Ejecutar en tu PC (desarrollo)

### 1) Backend (API)

En una terminal:

```bash
cd server
npm run dev
```

La API corre en `http://localhost:4000`.

Al primer arranque se crea un usuario inicial:
- Usuario: `admin`
- Contraseña: `admin`

### 2) Frontend (panel)

En otra terminal:

```bash
cd client
npm run dev -- --host
```

Abrir el panel en `http://localhost:5173`.

## Variables de entorno (opcional)

### Backend (`server`)
Puedes crear un `.env` con:
- `PORT` (default 4000)
- `JWT_SECRET` (importante cambiar en producción)
- `JWT_TTL` (default `8h`)

### Frontend (`client`)
Puedes crear un `.env` con:
- `VITE_API_URL` (ej: `http://localhost:4000`)

## Despliegue “en la red” (ministerio)

Opciones típicas:
- **Intranet**: servir el frontend (build) en IIS/Nginx/Apache y levantar la API en un servidor interno.
- **Nube**: frontend estático + API en VM/servicio de contenedores.

Notas mínimas para producción:
- Cambiar **JWT_SECRET**
- Crear usuarios reales (y deshabilitar `admin/admin`)
- Poner HTTPS
- Respaldos de la base de datos (o migrar a PostgreSQL/SQL Server)


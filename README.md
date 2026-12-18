# CrediSync · Planes de pago que siguen el ciclo del negocio

Prototipo funcional de un **sistema de apoyo a la decisión** para créditos MYPE de Caja Trujillo (propuesta del Desafío NEG-01, Cajathon 2026; proyecto del curso Ingeniería Empresarial, UNHEVAL). CrediSync estima el ciclo de ventas de cada negocio y propone, desde la admisión del crédito, un cronograma con cuotas adaptadas a ese ciclo en lugar de la cuota fija, respetando todas las reglas de la Caja y probándolo frente al riesgo.

- **Aplicación:** https://meripolino03-rori.github.io/credisync/
- **Motor (API):** https://credisync-motor.onrender.com/salud
- **Datos:** sintéticos (la Caja no comparte información real).

---

## 1. Qué hace

| Paso | Pantalla | Quién | Qué pasa |
|---|---|---|---|
| — | Cartera de clientes | Todos | Busca clientes por nombre, negocio, DNI o RUC; perfil con historial |
| 0 | Nueva evaluación (3 pasos) | Asesor | Cliente y evaluación económica → calendario del negocio (5 preguntas) → crédito |
| 1 | Elige el plan | Asesor | Plan equilibrado, prudente y por campaña, más la cuota fija para comparar; gráfico del ciclo |
| 2 | Ver detalle | Asesor | Por qué cada cuota es así, reglas, escenarios; también el detalle de la cuota fija |
| 3 | Ajustar | Asesor | Mueve cuotas; el motor recalcula al instante y sugiere correcciones |
| 4–5 | Sustento y core | Asesor | Informe formal en PDF, cronograma en CSV y envío a Riesgos |
| 6 | Revisión | Riesgos | Controles automáticos; valida u observa |
| 7 | Comité | Comité | Aprueba, observa o rechaza |
| — | Corrección | Asesor | Lo observado vuelve al asesor y se guarda como **nueva versión** enlazada |

Cada propuesta muestra **quién la creó** (nombre, rol, correo, fecha y hora), su número de expediente, su versión y **quién hizo el último movimiento**. Todo cambio de estado queda en la auditoría.

### Flujo de estados (lo valida la base de datos)

`Borrador → Propuesto → Validado por Riesgos (u Observado) → En comité → Aprobado (u Observado / Rechazado)`

### Roles y lo que ve cada uno (seguridad por filas, RLS)

| Rol | Ve | Puede |
|---|---|---|
| Asesor | Solo sus propuestas; toda la cartera de clientes | Evaluar, generar, ajustar, enviar y corregir |
| Riesgos | Todas las propuestas (bandeja: propuestas enviadas) | Validar u observar |
| Comité | Todas las propuestas (bandeja: en comité) | Aprobar, observar o rechazar |
| Admin | Todo | Cualquier paso y editar catálogos |

Cuentas de prueba (la contraseña se entrega por separado, **no** se guarda en el repositorio):

| Correo | Rol |
|---|---|
| asesor@credisync.pe | asesor |
| riesgos@credisync.pe | riesgos |
| comite@credisync.pe | comité |
| admin@credisync.pe | admin |

---

## 2. Arquitectura

Arquitectura **cliente-servidor de tres capas** (presentación, lógica y datos), con la base de datos como servicio (Supabase):

```
 Navegador (asesor, Riesgos, Comité)
        │
        ▼
 ┌─────────────────────────────┐        ┌──────────────────────────────┐
 │ Interfaz · React + TypeScript│ HTTPS │ Motor · Python + FastAPI      │
 │ GitHub Pages                 │──────▶│ Render                        │
 │ (clave publishable)          │        │ capas 1-2-3 + Monte Carlo     │
 └──────────────┬──────────────┘        └──────────────┬───────────────┘
                │ supabase-js (sesión del usuario)       │ clave secreta (solo servidor)
                ▼                                        ▼
        ┌────────────────────────────────────────────────────────┐
        │ Supabase · PostgreSQL + Auth + RLS + funciones + vistas │
        └────────────────────────────────────────────────────────┘
```

- **Una sola fuente de verdad para los números:** el motor. La interfaz y el informe solo muestran lo que el motor calculó.
- **La interfaz** guarda y lee datos directamente en Supabase con la sesión del usuario; la seguridad la impone la base de datos (RLS), no la pantalla.
- **El motor** lee los catálogos (productos, rubros, zonas, índices) con la clave secreta, que vive solo en Render.

**¿Es una arquitectura en estrella?** No. La base de datos es **relacional normalizada y transaccional (OLTP)**: clientes → evaluaciones → calendario → propuestas → cuotas y auditoría, más catálogos. Un **esquema en estrella** (una tabla de hechos rodeada de dimensiones) es propio de un almacén de datos para reportes. En CrediSync encajaría en la siguiente etapa descrita en el informe: un proceso ETL que lleve las propuestas aprobadas a un almacén con una tabla de hechos *créditos* y dimensiones *cliente, rubro, zona, producto, tiempo y asesor* para los reportes gerenciales.

### Tecnologías

| Capa | Tecnología |
|---|---|
| Interfaz | React 18, TypeScript, Vite, React Router, supabase-js |
| Motor | Python 3.12, FastAPI, NumPy, statsmodels (STL), OR-Tools (programación lineal) |
| Datos | Supabase: PostgreSQL 15+, Auth, Row Level Security, funciones `security definer`, vistas |
| Publicación | GitHub Pages (GitHub Actions) y Render (plan gratuito) |

### Modelo de datos

| Tabla | Contenido |
|---|---|
| `perfiles` | Usuario, nombre, rol y correo |
| `productos`, `sectores`, `zonas` | Catálogos (factor Cuota/Utilidad, plazos, topes; rubros nuevos con patrón prestado) |
| `series_sector_zona`, `indices_estacionales` | Capa 1: serie mensual e índice estacional por rubro y zona |
| `clientes` | DNI, RUC, negocio, rubro, zona, teléfono, dirección |
| `evaluaciones` | Evaluación económica del mes promedio, tipo de solicitud y cómo se verificaron las ventas |
| `calendarios_negocio` | Las 5 preguntas del calendario y ventas registradas opcionales |
| `propuestas`, `cuotas` | Cronograma, indicadores, ciclo, simulación, sustento, versión y propuesta padre |
| `eventos_auditoria` | Quién hizo qué, cuándo y con qué comentario |
| Vista `v_bandeja` | Bandeja con autor, rol, correo y último movimiento |
| Funciones | `cambiar_estado`, `buscar_cliente`, `listar_clientes`, `propuestas_cliente`, `crear_rubro` |

---

## 3. Cómo decide el motor

1. **Capa 1 · patrón del rubro y la zona.** Descompone la serie mensual (STL) y obtiene un índice por mes con promedio 1.0 y su banda.
2. **Capa 2 · ajuste al cliente.** Mezcla ese índice con el calendario del cliente; el peso del cliente es `evidencia / (evidencia + 6)` (las ventas registradas suman evidencia). Utilidad de cada mes = ventas estacionales × margen − gastos fijos, en tres escenarios (P10, P50, P90). La pantalla muestra la **confianza** de la estimación.
3. **Capa 3 · cronograma óptimo.** Agrupa los meses en periodos según las fases y resuelve un modelo lineal (OR-Tools) con las reglas de la Caja:
   - misma TEA y seguro; interés por días con base 360; orden de pago seguro → interés → capital; sin pendientes;
   - cuota ≤ factor × utilidad esperada de cada etapa y ≤ 95 % de la utilidad pesimista;
   - ninguna cuota amortiza más de 20 % del capital y las tres mayores no superan 55 %.
4. **Protección frente a una campaña retrasada.** El motor prueba varios niveles para la primera cuota de campaña (la más expuesta si la campaña llega tarde), traslada ese capital a los meses siguientes y, con la simulación, elige el plan que **no tenga más impago ni más pérdida esperada que la cuota fija en ningún escenario**. Si una alternativa no lo logra, se marca con "Riesgo si…" y no se recomienda.
5. **Prueba de riesgo (Monte Carlo).** 2,000 trayectorias por escenario: base, ventas −30 %, campaña retrasada 1 mes + El Niño y choque socioeconómico.

Resultado del caso de la librería (S/ 12,000 a 12 meses, TEA 32 %, julio con repunte):

| Escenario | Plan recomendado | Cuota fija |
|---|---|---|
| Base | 0 % | 0.9 % |
| Ventas −30 % | 35 % | 87 % |
| Campaña retrasada + El Niño | 4.7 % | 11.4 % |
| Choque socioeconómico | 9.7 % | 36 % |
| Interés total | S/ 1,684 | S/ 1,925 |

La prueba `test_plan_recomendado_no_tiene_mas_riesgo_que_la_cuota_fija` verifica esta condición en cada cambio.

### Servicios de la API

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/salud` | Estado del motor y origen de los catálogos (`supabase` o `local`) |
| GET | `/catalogos` | Productos, rubros y zonas |
| POST | `/ciclo` | Capas 1 y 2 |
| POST | `/plan` | Ciclo + 3 alternativas + cuota fija + simulación |
| POST | `/validar` | Revisa un cronograma ajustado a mano y sugiere correcciones |
| POST | `/sustento` | Texto del sustento para el comité (plantillas, sin inventar cifras) |
| POST | `/admin/recalcular-indices` | Recalcula la capa 1 (protegido con `x-admin-key`) |

---

## 4. Seguridad y manejo de claves

| Clave | Dónde vive | ¿Se sube a GitHub? |
|---|---|---|
| URL de Supabase | Variables de GitHub Actions, Render y `.env` local | Sí puede (no es secreta) |
| Clave **publishable** (`sb_publishable_…`) | Variable `VITE_SUPABASE_ANON_KEY` de GitHub Actions y `frontend/.env` | Es pública por diseño; la base está protegida con RLS |
| Clave **secreta** (`sb_secret_…`) | Solo en Render (variable de entorno) y en `backend/.env` local | **Nunca** |
| `ADMIN_API_KEY` | Render (generada automáticamente) y `backend/.env` local | **Nunca** |
| Contraseñas de las cuentas | Supabase Auth (cifradas) | **Nunca** |

- `.gitignore` excluye `.env`, `node_modules`, `.venv` y `dist`. El repositorio solo trae `*.env.example` vacíos.
- Se revisó el historial completo del repositorio: no contiene claves secretas.
- Si alguna vez se filtrara la clave secreta: Supabase → Settings → API Keys → crear una nueva, borrar la anterior y actualizarla en Render.

---

## 5. Estructura del repositorio

```
credisync/
├── frontend/                 Interfaz React (pages/, components/, lib/, styles.css)
├── backend/
│   ├── app/main.py           API FastAPI
│   ├── app/servicio.py       Orquesta ciclo, planes, cuota fija y sustento
│   ├── app/motor/            capa1, capa2, capa3 (optimizador), pagos, simulacion, explicacion
│   └── tests/                Pruebas del motor y de la API (pytest)
├── supabase/
│   ├── migrations/001…007    Esquema, seguridad, permisos y mejoras (en orden)
│   ├── seed.sql              Catálogos, series e índices sintéticos
│   └── roles.sql             Asigna los roles de las cuentas de prueba
├── scripts/generar_datos.py  Genera seed.sql
├── .github/workflows/pages.yml  Publicación de la interfaz en GitHub Pages
├── render.yaml               Publicación del motor en Render
└── docs/capturas/            Capturas de cada pantalla
```

---

## 6. Instalación desde cero

### 6.1 Base de datos (Supabase → SQL Editor, en este orden)

1. `migrations/001_esquema.sql`
2. `migrations/002_seguridad_rls.sql`
3. `migrations/003_permisos.sql`
4. `seed.sql`
5. `migrations/004_flujo_asesor.sql`
6. Crear las cuentas en la app (Authentication → Sign In / Providers → Email: desactivar *Confirm email*)
7. `migrations/005_cartera_clientes.sql` (carga 10 clientes de ejemplo)
8. `migrations/006_motor_mas_seguro.sql`
9. `migrations/007_trazabilidad.sql`
10. `roles.sql`

En macOS se copia cada archivo con `pbcopy < supabase/migrations/001_esquema.sql`, se pega en una consulta nueva y se presiona **Run**. Las pestañas "Untitled query" del editor son borradores: aunque desaparezcan, lo ejecutado ya quedó en la base.

### 6.2 Motor en tu computadora

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # completar SUPABASE_URL y la clave secreta
pytest                      # 10 pruebas
uvicorn app.main:app --reload --port 8000
```

### 6.3 Interfaz en tu computadora

```bash
cd frontend
npm install
cp .env.example .env        # URL, clave publishable y VITE_API_URL=http://localhost:8000
npm run dev                 # http://localhost:5173
```

### 6.4 Publicar en internet

1. **Render:** New → Blueprint → este repositorio (lee `render.yaml`). Completar `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (clave secreta). Comprobar `/salud` → `"catalogos":"supabase"`.
2. **GitHub Pages:** Settings → Pages → Source: **GitHub Actions**. Settings → Secrets and variables → Actions → **Variables**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable) y `VITE_API_URL` (dirección de Render).
3. `git push` a `main`: la pestaña **Actions** publica la interfaz en `https://<usuario>.github.io/credisync/`.

---

## 7. Límites conocidos

- **Datos sintéticos:** índices y clientes de ejemplo simulados; las cifras sirven para comparar alternativas, no para estimar la mora real (eso lo mide el piloto propuesto).
- **Explicaciones con plantillas:** no se usa un modelo de lenguaje; el texto solo repite cifras del motor (el "plan B" descrito en el informe).
- **Variante "por campaña":** por diseño concentra pagos; en algunos clientes tiene más riesgo que la cuota fija si la campaña se retrasa, y el sistema lo advierte.
- **Sin conexión al core real:** el "core" es una simulación; el cronograma se exporta en CSV y en PDF.
- **Plan gratuito:** Render se duerme tras 15 minutos sin uso (la primera consulta tarda cerca de un minuto) y Supabase puede pausar un proyecto inactivo por varios días (se reactiva con *Restore project*).

---

## 8. Problemas frecuentes

| Síntoma | Solución |
|---|---|
| "Falta configurar Supabase" | Crear `frontend/.env` (local) o las variables de GitHub (publicado) |
| "No se pudieron leer los catálogos" | Falta `seed.sql`, o se ejecutó antes que `001_esquema.sql` |
| "permission denied for table" | Falta `003_permisos.sql` |
| "Falta ejecutar el archivo 00X…" | Ejecutar esa migración en Supabase |
| "El motor no respondió" (publicado) | Render se estaba despertando: esperar un minuto y reintentar |
| `/salud` responde `"local"` | Falta o es incorrecta la clave secreta en Render o en `backend/.env` |
| Una cuenta de Riesgos o Comité no ve nada | No se ejecutó `roles.sql`, o la propuesta sigue en borrador (debe enviarse a Riesgos) |
| "Cambio no permitido" | Ese rol no puede hacer ese cambio de estado |
| `Address already in use` | El motor ya está encendido en otra pestaña de la Terminal |

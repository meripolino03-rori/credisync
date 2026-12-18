# CrediSync · Sistema de planes de pago por ciclo

Sistema de apoyo a la decisión que estima el ciclo económico de un cliente MYPE y propone, desde la admisión del crédito, un cronograma con cuotas y periodos que siguen ese ciclo, respetando las reglas de Caja Trujillo.

Proyecto académico del curso **Ingeniería Empresarial (UNHEVAL, 2026-II)**. Funciona con **datos sintéticos**: no usa información real de clientes.

---

## 1. Cómo está armado

```
Navegador (React)  ──►  Supabase (PostgreSQL + Auth + RLS)   guarda clientes, evaluaciones, propuestas, cuotas y auditoría
       │
       └──────────►  API del motor (Python · FastAPI)         calcula: ciclo → cronograma → riesgo → explicación
                         └─ lee los catálogos e índices de Supabase (o del archivo local si no hay conexión)
```

| Pieza | Qué hace | Dónde está |
|---|---|---|
| **Base de datos** | Tablas, roles, seguridad por filas (RLS), flujo de estados y auditoría | `supabase/migrations/` |
| **Datos semilla** | 3 productos, 7 rubros, 4 zonas, series 2019-2025 e índices estacionales | `supabase/seed.sql` |
| **Capa 1** | Patrón estacional del rubro en la zona (descomposición STL) | `backend/app/motor/capa1.py` |
| **Capa 2** | Ajuste del patrón al cliente (P10, P50, P90) | `backend/app/motor/capa2.py` |
| **Capa 3** | Cronograma óptimo con OR-Tools (programación lineal) | `backend/app/motor/capa3.py` |
| **Motor de pagos** | Seguro → interés → capital, interés por días en base 360 | `backend/app/motor/pagos.py` |
| **Prueba de riesgo** | Simulación Monte Carlo (2,000 trayectorias, 4 escenarios) | `backend/app/motor/simulacion.py` |
| **Explicaciones** | Texto de cada cuota y del sustento (plantillas, sin inventar cifras) | `backend/app/motor/explicacion.py` |
| **Interfaz web** | Pantallas 0 a 4 del asesor y bandejas de Riesgos y Comité | `frontend/src/` |

### Pantallas

| Pantalla | Ruta | Usuario |
|---|---|---|
| 0 · Calendario del negocio y evaluación | `/nueva` | Asesor |
| 1 · Elige el plan de pagos (gráfico del ciclo y 3 alternativas + cuota fija) | `/planes` | Asesor |
| 2 · Ver detalle (cuota por cuota, reglas y riesgo) | `/detalle` | Asesor |
| 3 · Ajustar cuotas (recalcula y sugiere correcciones) | `/ajustar` | Asesor |
| 4 · Sustento para comité (imprimible en PDF) | `/sustento` | Asesor |
| 6 y 7 · Bandeja de Riesgos y del Comité | `/bandeja` y `/propuesta/:id` | Riesgos y Comité |

### Flujo de estados (lo controla la base de datos)

`Borrador → Propuesto → Validado u Observado → En comité → Aprobado, Observado o Rechazado`

Cada cambio queda registrado en `eventos_auditoria` con usuario, fecha y comentario. Para observar una propuesta, el comentario es obligatorio.

---

## 2. Requisitos

- **Python 3.11 o superior** → https://www.python.org/downloads/ (en Windows marca *"Add Python to PATH"* al instalar).
- **Node.js 20 o superior** → https://nodejs.org/
- Una cuenta gratuita en **Supabase** → https://supabase.com
- Un editor, por ejemplo **Visual Studio Code**.

Comprueba en una terminal:

```bash
python --version     # Python 3.11 o más
node --version       # v20 o más
```

---

## 3. Paso a paso

### Paso 1 · Crear el proyecto en Supabase

1. Entra a https://supabase.com y haz clic en **New project**.
2. Ponle de nombre `credisync`, escribe una contraseña para la base de datos (guárdala) y elige la región **South America (São Paulo)**.
3. Espera uno o dos minutos a que el proyecto termine de crearse.

### Paso 2 · Crear las tablas y cargar los datos

En Supabase, ve al menú **SQL Editor → New query** y ejecuta estos archivos **en este orden**. En cada uno, copia todo el contenido, pégalo en el editor y presiona **Run**:

1. `supabase/migrations/001_esquema.sql` → crea tablas, funciones, disparadores y la vista de bandeja.
2. `supabase/migrations/002_seguridad_rls.sql` → activa la seguridad por filas.
3. `supabase/migrations/003_permisos.sql` → da permisos a la API sobre las tablas (sin esto sale *permission denied for table*).
4. `supabase/seed.sql` → carga productos, rubros, zonas, series e índices estacionales.
5. `supabase/migrations/004_flujo_asesor.sql` → búsqueda de clientes por DNI/RUC, rubros nuevos, tipo de solicitud y verificación de ventas.
6. `supabase/migrations/005_cartera_clientes.sql` → cartera de clientes (DNI, RUC, teléfono, dirección) y 10 clientes de ejemplo. Ejecútalo después de crear tu primer usuario.
7. `supabase/migrations/006_motor_mas_seguro.sql` → ajusta los clientes de ejemplo (julio con repunte para Rosa Paredes y gastos que permiten un crédito).

Verifica en **Table Editor** que `indices_estacionales` tenga **336 filas** (7 rubros × 4 zonas × 12 meses).

### Paso 3 · Configurar el inicio de sesión

1. Ve a **Authentication → Sign In / Providers → Email** y verifica que esté activado.
2. Para hacer pruebas sin revisar el correo, desactiva **Confirm email** y guarda.

### Paso 4 · Copiar las claves

En **Project Settings → API** (o **Data API / API Keys**) copia:

| Dato | Dónde se usa |
|---|---|
| **Project URL** | backend y frontend |
| **anon / public key** | solo frontend |
| **service_role / secret key** | solo backend (¡nunca en el frontend ni en GitHub!) |

### Paso 5 · Poner en marcha el motor (backend)

Abre una terminal en la carpeta del proyecto:

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS o Linux:
source .venv/bin/activate

pip install -r requirements.txt
```

Crea el archivo de configuración copiando el ejemplo:

```bash
# Windows:
copy .env.example .env
# macOS o Linux:
cp .env.example .env
```

Abre `backend/.env` y completa:

```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=la-clave-service_role
ADMIN_API_KEY=inventa-una-clave
CORS_ORIGINS=http://localhost:5173
```

Comprueba que todo funcione y arranca la API:

```bash
pytest                      # deben salir 9 pruebas aprobadas
uvicorn app.main:app --reload --port 8000
```

Abre http://localhost:8000/salud: debe responder `{"estado":"ok","catalogos":"supabase"}`. Si dice `"local"`, la API funciona, pero no está leyendo Supabase; revisa el `.env`.
En http://localhost:8000/docs puedes probar cada servicio desde el navegador.

> Deja esta terminal abierta mientras usas el sistema.

### Paso 6 · Poner en marcha la interfaz (frontend)

Abre **otra** terminal:

```bash
cd frontend
npm install
# Windows:
copy .env.example .env
# macOS o Linux:
cp .env.example .env
```

Abre `frontend/.env` y completa:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=la-clave-anon
VITE_API_URL=http://localhost:8000
```

Arranca la interfaz:

```bash
npm run dev
```

Abre http://localhost:5173

### Paso 7 · Crear los usuarios y asignar roles

1. En la pantalla de inicio, haz clic en **Regístrate** y crea tres cuentas (por ejemplo `asesor@…`, `riesgos@…` y `comite@…`). Todas se crean con rol **asesor**.
2. En Supabase → **SQL Editor**, abre `supabase/roles.sql`, cambia los correos por los que usaste y ejecútalo.
3. Cierra sesión y vuelve a entrar: los usuarios de Riesgos y Comité verán la **Bandeja** en el menú.

### Paso 8 · Probar el flujo completo (demostración)

1. Entra como **asesor** → **Nueva evaluación** → **Cargar cliente de ejemplo** (librería de útiles escolares en Trujillo, S/ 12,000 a 12 meses, TEA 32%).
2. Presiona **Estimar ciclo y generar plan**. En la pantalla 1 verás el ciclo, la alternativa recomendada, dos variantes y la cuota fija.
3. Elige **Equilibrada → Ver detalle**: revisa la explicación de cada cuota, las reglas y la prueba de riesgo.
4. En **Ajustar**, baja la cuota 4 a `300` y presiona **Recalcular**: el sistema muestra los pendientes que se generan, las reglas que se rompen y cómo corregirlas.
5. Ve a **Sustento**, imprímelo en PDF si quieres y presiona **Enviar a Riesgos**.
6. Entra como **riesgos** → **Bandeja** → **Revisar** → **Validar** → **Pasar a comité**.
7. Entra como **comité** → **Bandeja** → **Aprobar**. En la propuesta verás todo el historial de auditoría.

Para ver la regla *"si no hay un plan seguro, no se propone ninguno"*, sube el monto del ejemplo a **S/ 19,000**. El sistema no propone ningún plan y sugiere el monto máximo viable.

### Paso 9 · Publicar en internet (opcional)

**Motor en Render** (https://render.com → New → Web Service, conectado a tu repositorio de GitHub):

- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Variables de entorno: las mismas de `backend/.env`. En `CORS_ORIGINS` agrega la URL que te dé Vercel.

**Interfaz en Vercel** (https://vercel.com → Add New → Project):

- Root directory: `frontend` · Framework: **Vite**
- Variables de entorno: las tres `VITE_…`. En `VITE_API_URL` pon la URL de Render.

**En Supabase**, ve a **Authentication → URL Configuration** y pon en **Site URL** la dirección de Vercel.

> El plan gratuito de Render "duerme" el servicio cuando no se usa. La primera llamada puede tardar unos 30 segundos.

### Paso 10 · Actualizar los índices estacionales (opcional)

Si cambias o agregas series en `series_sector_zona`, recalcula la capa 1 con STL:

```bash
curl -X POST http://localhost:8000/admin/recalcular-indices -H "x-admin-key: TU_ADMIN_API_KEY"
```

Para regenerar todos los datos sintéticos y el archivo `seed.sql`, ejecuta `python scripts/generar_datos.py`.

---

## 4. Servicios de la API

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/salud` | Estado del servicio |
| GET | `/catalogos` | Productos, rubros y zonas |
| POST | `/ciclo` | Capas 1 y 2: ciclo del cliente |
| POST | `/plan` | Ciclo + 3 alternativas + cuota fija + simulación |
| POST | `/validar` | Revisa un cronograma ajustado a mano |
| POST | `/sustento` | Texto del informe para el comité |
| POST | `/admin/recalcular-indices` | Recalcula la capa 1 en Supabase |

---

## 5. Cómo decide el motor

1. **Capa 1:** toma la serie mensual del rubro en la zona, la separa en tendencia, estacionalidad y residuo (STL) y obtiene un índice por mes con promedio 1.0.
2. **Capa 2:** mezcla ese índice con el calendario del cliente. El peso del cliente es `evidencia / (evidencia + 6)`, de modo que, mientras más datos propios tenga, más pesa su información. La utilidad de cada mes se calcula como **ventas estacionales × margen − gastos fijos**. Se generan tres escenarios: P10, P50 y P90.
3. **Capa 3:** agrupa los meses en periodos (cada mes de campaña es un periodo; los meses flojos se juntan) y resuelve un modelo lineal con OR-Tools. Las restricciones son:
   - cuota ≤ factor × utilidad esperada de la etapa;
   - cuota ≤ 95% de la utilidad pesimista;
   - ninguna cuota amortiza más de 20% del capital, y las tres mayores no superan el 55%;
   - no quedan pendientes.

   La alternativa **equilibrada** reparte el esfuerzo de manera pareja entre las etapas; la **prudente** deja más margen y paga capital en todos los periodos; la de **campaña** paga lo antes posible en pocos pagos grandes.
4. **Redondeo:** las cuotas se redondean a decenas sin dejar pendientes, y la última cuota cierra el saldo.
5. **Prueba de riesgo:** 2,000 trayectorias de ventas con choques aleatorios, en cuatro escenarios: base, ventas −30%, campaña retrasada + El Niño, y choque socioeconómico. El cliente empieza con un pequeño colchón y ahorra el 35% de lo que le sobra en cada periodo.

El motor de pagos reproduce al céntimo el cronograma del informe: interés S/ 1,523.52, seguro S/ 51.63 y TCEA 33.22%. Esto se comprueba en `backend/tests/test_motor.py`.

---

## 6. Límites conocidos (para decirlos en la sustentación)

- **Datos sintéticos.** Los índices salen de series simuladas que imitan la forma de los datos públicos, no de datos reales de la Caja.
- **Explicaciones con plantillas.** No se conecta a un modelo de lenguaje. El texto solo usa cifras que calculó el motor.
- **Escenario de campaña retrasada.** Como el plan concentra pagos en la temporada alta, si la campaña llega un mes tarde su riesgo simulado puede ser mayor que el de la cuota fija. El sistema lo muestra con transparencia. Es una de las razones para validar con un piloto.
- **Sin conexión al core de la Caja.** La integración con el sistema real queda fuera del alcance del prototipo; el cronograma se guarda en Supabase.

---

## 7. Problemas frecuentes

| Síntoma | Solución |
|---|---|
| "Falta configurar Supabase" | Crea `frontend/.env` y reinicia `npm run dev`. |
| "No se pudieron leer los catálogos" | No ejecutaste `seed.sql`, o lo hiciste antes que `001_esquema.sql`. |
| "Failed to fetch" al generar el plan | La API no está corriendo, o `VITE_API_URL` es incorrecta, o falta tu dominio en `CORS_ORIGINS`. |
| `/salud` responde `"local"` | Falta o es incorrecta `SUPABASE_SERVICE_ROLE_KEY` en `backend/.env`. |
| "new row violates row-level security" | Estás intentando editar algo que no te pertenece, o una propuesta que ya no está en borrador. |
| "Cambio no permitido" | Ese rol no puede hacer ese cambio de estado. Revisa los roles con `roles.sql`. |
| No llega el correo de confirmación | Desactiva **Confirm email** (Paso 3). |

## Diseño de la interfaz

La interfaz sigue la sección 2.4.7 del informe: tres colores con un solo significado cada uno (petróleo para lo que recomienda el sistema y los meses de más venta, lavanda para lo que requiere atención y los meses de compra, carbón para la estructura y la comparación), barra lateral oscura, botones en píldora con la flecha ↗ y una sola acción principal por pantalla. Las capturas de cada pantalla están en `docs/capturas/`.

| Pantalla del informe | Ruta en la app |
|---|---|
| Cartera de clientes (perfil e historial) | `/clientes` |
| 0 · Nueva evaluación en 3 pasos (cliente, calendario, crédito) | `/nueva` |
| 1 · Elige el plan de pagos (y "Así es su negocio") | `/planes` |
| 2 · Por qué cada cuota es así | `/detalle` |
| 3 · Ajustar cuotas (recalcula al instante) | `/ajustar` |
| 4 y 5 · Sustento y propuesta en el core | `/sustento` |
| 6 · Controles y supuestos (Riesgos) | `/propuesta/:id` con rol riesgos |
| 7 · Comité | `/propuesta/:id` con rol comite |

## Cómo se protege el plan frente a una campaña retrasada

El motor no se queda con el primer plan que cumple las reglas. Prueba varios niveles de protección para el primer
mes de campaña (el más expuesto si la campaña llega tarde) y, con la simulación Monte Carlo, elige el plan que no
tenga más impago ni más pérdida esperada que la cuota fija en ningún escenario (base, ventas −30 %, campaña tarde +
El Niño y choque socioeconómico). Si una alternativa sigue teniendo más riesgo que la cuota fija en algún escenario,
la pantalla lo marca con "Riesgo si…" y no se recomienda. En el caso de la librería (S/ 12,000 a 12 meses) el plan
recomendado queda así frente a la cuota fija: impago 0 % vs 0.9 % (base), 35 % vs 87 % (ventas −30 %), 4.7 % vs 11 %
(campaña tarde + El Niño) y 9.7 % vs 36 % (choque), con menos interés total (S/ 1,684 vs S/ 1,925).

## Publicar en internet (link para compartir)

- **Motor (backend):** Render, plan gratuito, con el archivo `render.yaml` (New → Blueprint). Se duerme tras 15 minutos sin uso y tarda cerca de un minuto en despertar.
- **Interfaz (frontend):** GitHub Pages con `.github/workflows/pages.yml`. Variables del repositorio: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable) y `VITE_API_URL` (dirección de Render). El link queda en `https://<usuario>.github.io/credisync/`.
- La clave secreta de Supabase solo va en Render, nunca en GitHub.

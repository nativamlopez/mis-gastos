# Mis gastos

App interna (PWA) para registrar gastos desde el celular, con foto del comprobante,
medio de pago y si es de oficina o personal; después se filtra y se exporta a Excel.

| Carpeta | Contenido |
|---|---|
| `backend/` | API FastAPI + SQLAlchemy 2 + Alembic (PostgreSQL 16) |
| `frontend/` | PWA React + Vite + TypeScript, mobile-first; nginx para producción |
| `docker-compose.yml` | Producción (Dokploy): PostgreSQL + API + web |
| `docker-compose.local.yml` | Para probar el mismo stack en tu PC (publica el puerto 8090) |
| `docker-compose.dev.yml` | Solo PostgreSQL, para desarrollar (puerto 5442) |
| `.env.example` | Variables de producción |

---

## Despliegue en Dokploy

El stack tiene tres servicios: `gastos-db` (PostgreSQL 16), `gastos-api` (FastAPI; al arrancar
aplica las migraciones y el seed) y `gastos-web` (nginx: sirve la PWA y reenvía `/api` a la API).
Solo `gastos-web` recibe tráfico de afuera.

### 1. Preparar credenciales

En tu PC, con Docker:

```powershell
docker build -t mis-gastos-api ./backend
```

```powershell
docker run --rm -it mis-gastos-api python -m app.cli hash-password
```

```powershell
docker run --rm mis-gastos-api python -m app.cli secreto
```

El primero pide la contraseña del jefe y muestra `APP_PASSWORD_HASH='...'`; el segundo, `JWT_SECRET='...'`.

### 2. Crear la app en Dokploy

1. En tu proyecto: **Create Service → Compose**. Origen: este repositorio (Git), rama principal,
   ruta del compose `./docker-compose.yml`.
2. **Environment**: pega el contenido de `.env.example` con tus valores. El hash y el secreto
   van **entre comillas simples** tal como los imprimió el comando (el hash tiene `$`; sin las
   comillas, Docker Compose los reemplaza y la API no arranca: lo dice en su log).
   `POSTGRES_PASSWORD`: una contraseña larga, solo letras, números, `-` y `_`.
3. **Advanced → Isolated Deployments**: actívalo (cada app en su propia red; así los nombres
   de servicio no chocan con los de otras apps del servidor).
4. **Domains → Add Domain**: servicio `gastos-web`, puerto `80`, el subdominio (por ejemplo
   `gastos.tuempresa.com`), HTTPS activado con Let's Encrypt. Antes crea el registro DNS tipo A
   del subdominio apuntando a la IP del servidor.
5. **Deploy**. Cuando termine, abre `https://gastos.tuempresa.com` e inicia sesión.

Notas:

- No hace falta publicar puertos: Traefik (de Dokploy) llega a `gastos-web` por la red interna.
- Los datos viven en dos volúmenes con nombre: `gastos-pgdata` (base) y `gastos-fotos` (fotos).
  Sobreviven a los redeploys. Para respaldarlos, usa **Volume Backups** de Dokploy sobre ambos.
- La cookie de sesión es `Secure`: la app tiene que abrirse por HTTPS (con Let's Encrypt ya lo está).
- Actualizar: push al repositorio y **Deploy** (o activa Auto Deploy). La PWA se actualiza sola en
  los celulares al abrirla; lo pendiente de subir no se pierde.

### 3. En el celular del jefe

- **iPhone**: abrir el subdominio en Safari; la primera vez la app explica "Compartir → Agregar a
  inicio". Después usar siempre el ícono (en iPhone, Safari y la app instalada guardan los datos
  por separado).
- **Android (Chrome)**: menú ⋮ → **Instalar app** (o "Agregar a pantalla principal").
- Iniciar sesión una vez con señal: la sesión dura 90 días y se renueva sola al usarla.

---

## Probar el stack Docker en tu PC

```powershell
Copy-Item .env.example .env
```

Completa `.env` (para pruebas puedes usar el usuario y hash de desarrollo de `backend/.env.example`), y:

```powershell
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

Abre <http://localhost:8090>. Para simular "sin señal", detén la API y vuelve a levantarla:

```powershell
docker compose -f docker-compose.yml -f docker-compose.local.yml stop gastos-api
```

```powershell
docker compose -f docker-compose.yml -f docker-compose.local.yml start gastos-api
```

---

## Desarrollo local

Requisitos: Docker Desktop y Python 3.12 o superior.

### 1. Base de datos

```powershell
docker compose -f docker-compose.dev.yml up -d
```

PostgreSQL queda en `127.0.0.1:5442` (usuario, clave y base: `gastos`).
Se usa `127.0.0.1` y no `localhost` porque en Windows `localhost` intenta IPv6 primero y tarda.

### 2. Backend

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8010
```

- Documentación interactiva: <http://127.0.0.1:8010/api/docs>
- El usuario y la contraseña de desarrollo están en `backend/.env.example`.
  En `/api/docs`, ejecuta primero `POST /api/auth/login`: la cookie de sesión queda
  guardada en el navegador y los demás endpoints ya funcionan.

### 3. Frontend

Requisitos: Node 22 o superior. Con el backend corriendo en el puerto 8010:

```powershell
cd frontend
npm install
npm run dev
```

Abre <http://localhost:5190>. Vite reenvía `/api` al backend, así que la cookie de sesión
funciona igual que en producción. Para probarlo desde el celular en la misma red Wi-Fi:
`npm run dev:red` y abre `http://IP-DE-TU-PC:5190` (Windows puede pedir permiso en el firewall).

`npm run build` revisa los tipos y genera `frontend/dist/`.

### 4. Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
```

```powershell
cd frontend
npm test
```

Los del frontend prueban la cola de sincronización contra un servidor falso (sin señal,
respuestas perdidas, cambios durante la subida, 410, 422).

Los del backend crean (si no existe) la base `gastos_test` en el PostgreSQL de desarrollo, la
arman desde las migraciones y deshacen los cambios de cada test. Otra base: variable `TEST_DATABASE_URL`.

### 5. Probar sin conexión

El service worker solo existe en la versión compilada (en `npm run dev` no se registra):

```powershell
cd frontend
npm run build
npm run preview
```

Abre <http://localhost:5191> con el backend corriendo e inicia sesión. Después:

1. Detén el backend y registra gastos: se guardan al instante y aparece el chip "N por subir".
   En "Mis gastos" se ven con la nube ámbar y el aviso "Sin conexión".
2. Detén también `npm run preview` y recarga: la app abre igual (desde el service worker).
3. Vuelve a levantar todo: al abrir la app, al volver la señal o en 60 s se suben solos y el chip desaparece.

En el navegador también sirve DevTools → Network → "Offline".

### Credenciales propias

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.cli hash-password   # pide la contraseña y muestra APP_PASSWORD_HASH
.\.venv\Scripts\python.exe -m app.cli secreto         # genera JWT_SECRET
```

Pega las líneas tal como salen (con comillas simples: el hash bcrypt tiene `$`).

---

## Frontend

```
frontend/src/
  App.tsx              sesión (login) y navegación
  api/                 cliente HTTP y tipos de la API
  datos/               base local (IndexedDB), cola de sincronización, gastos, catálogos y export
  lib/                 formatos (1.234,50), fechas en hora de Bolivia, rutas, preferencias
  componentes/         barra inferior, toast, confirmación, interruptor, control segmentado
  pantallas/           Login, Registrar, EditarGasto, MisGastos, Ajustes
  estilos.css          diseño (Inter, #F6F7F9, tarjetas de 16 px, teal #0F766E)
```

- Navegación por hash (`#/`, `#/gastos`, `#/gastos/<id>`, `#/ajustes`): el botón "atrás"
  de Android funciona y nginx no necesita reglas especiales.
- El monto acepta coma o punto ("85,5", "1.234,50", "1,234.50"); al salir del campo se
  muestra como `1.234,50`. Un único separador con exactamente 3 cifras después se toma
  como separador de miles ("1.500" = mil quinientos).
- Moneda y medio de pago usados la última vez quedan guardados en el teléfono (`localStorage`).
- Los totales de "Mis gastos" se suman en centavos (sin errores de redondeo) y respetan
  los filtros activos.

### Sin conexión (`src/datos/`)

- `bd.ts`: IndexedDB del teléfono con tres almacenes: `gastos` (copia local de lo que se
  ve), `cola` (cambios por subir, uno por gasto) y `kv` (medios de pago y monedas).
- `sincronizacion.ts`: la cola. Cada gasto se guarda primero en el teléfono con su uuid y
  queda pendiente. Se sube en orden al abrir la app, con el evento `online`, después de cada
  guardado, al volver a la app y cada 60 s si queda algo. No usa Background Sync (no existe en iOS).
  - Editar antes de subir reemplaza el pendiente: viaja solo el estado final.
  - Crear y eliminar sin haber intentado subir: se descarta, no viaja nada.
  - Respuesta perdida: se reintenta; el servidor no duplica (PUT por uuid).
  - Un cambio hecho mientras se sube no se pierde (número de versión por gasto).
  - 410 (eliminado en el servidor): se quita del teléfono. 422: queda pendiente con el motivo
    y en la lista dice "No se pudo subir · toca para corregir".
  - 401 (sesión vencida): se pide el login y después sigue subiendo; nada se pierde.
- `gastos.ts`: "Mis gastos" pide la lista al servidor y actualiza la copia local; sin señal
  muestra la copia local con el aviso "Sin conexión". Lo pendiente siempre aparece.
- La app abre sin señal si ya se había iniciado sesión antes en ese teléfono.
- Se pide `navigator.storage.persist()` al guardar el primer gasto, para que el navegador no
  borre los datos locales.
- Service worker (`vite-plugin-pwa`): guarda la app completa (~340 KB). Las versiones nuevas
  se aplican al abrir la app o cuando pasa a segundo plano, nunca en medio de un registro.

### Fotos

- El botón "Foto del comprobante (opcional)" abre la cámara trasera
  (`<input type="file" accept="image/*" capture="environment">`). Después muestra la
  miniatura con "Retomar" y "Quitar".
- `src/lib/fotos.ts` la comprime en el teléfono antes de guardarla: lado mayor de 1600 px,
  JPEG con calidad 0,7, orientación EXIF corregida. Al redibujarla se pierden los metadatos
  (ubicación GPS incluida).
- La foto se guarda en IndexedDB junto con el gasto (almacén `fotos`). La cola sube primero
  el gasto y después la foto; cuando el servidor confirma, la foto se borra del teléfono.
  "Quitar" en un gasto ya subido manda `DELETE /gastos/{id}/foto`.
- Lista: miniatura de 120 px del servidor (`?v=<actualizado_en>` para no usar una vieja); si la
  foto aún no se subió, se muestra la del teléfono.

### Exportar (botón "Excel" de Mis gastos)

- Pide `GET /api/export` con los filtros activos de la pantalla y recibe un ZIP.
- Si quedan gastos sin subir, primero intenta subirlos; si no puede (sin señal), avisa que el
  Excel no los va a incluir y pregunta si exportar igual.
- En el celular comparte el ZIP con la Web Share API (`navigator.share` con `files`) si el
  navegador lo acepta (iPhone sí; Chrome Android no acepta ZIP y entonces se descarga).
  Si Safari pide un toque nuevo porque preparar el ZIP tardó, aparece la hoja "El Excel está
  listo" con "Compartir" y "Descargar". En la computadora, descarga normal.

### Instalación (PWA)

- `manifest.json` (generado por `vite-plugin-pwa` desde `vite.config.ts`): nombre "Mis gastos",
  `display: standalone`, `theme_color` #0F766E, íconos de 192 y 512 px y uno `maskable`.
- Íconos en `frontend/public/` (se regeneran con `frontend/scripts/iconos.py`), más
  `apple-touch-icon.png` para iPhone y `favicon.svg`.
- `AyudaInstalar.tsx`: la primera vez en iPhone/iPad con Safari (sin instalar) explica
  "Compartir → Agregar a inicio".
- nginx (`frontend/nginx/`): `sw.js`, `manifest.json` e `index.html` sin caché (así llegan las
  versiones nuevas), `/assets/` con caché de un año, cabeceras de seguridad (CSP, HSTS, etc.) y
  fotos de hasta 20 MB hacia `/api`.

---

## Backend

```
backend/
  app/
    main.py        arma la app, errores en español, routers bajo /api
    config.py      variables de entorno
    security.py    bcrypt + JWT en cookie httpOnly
    models/        tablas SQLAlchemy
    schemas/       entrada/salida (Pydantic)
    services/      reglas de negocio
    routers/       endpoints HTTP
  alembic/versions/
    0001_esquema.py   tablas, FKs, checks e índices
    0002_seed.py      Efectivo, QR / Transferencia, BOB (por defecto, "Bs") y USD
  tests/
```

### Endpoints

Todos bajo `/api`. Salvo `salud` y `auth/login`, requieren la cookie de sesión (si no, 401).
Los errores vuelven como `{"detail": "mensaje para mostrar"}`.

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/salud` | Healthcheck (API + base) |
| POST | `/auth/login` | `{usuario, password}` → cookie `sesion` (httpOnly, SameSite=Lax, 90 días; Secure en producción) |
| POST | `/auth/logout` | Borra la cookie |
| GET | `/auth/yo` | Usuario de la sesión; renueva la cookie si tiene más de 1 día |
| GET | `/medios-pago` | Todos (activos e inactivos), en orden, con `num_gastos` |
| POST | `/medios-pago` | `{nombre, ultimos4?}` (ultimos4: exactamente 4 números) |
| PATCH | `/medios-pago/{id}` | `{nombre?, ultimos4?, activo?}` |
| PUT | `/medios-pago/orden` | `{ids: [...]}` con todos los medios en el nuevo orden |
| DELETE | `/medios-pago/{id}` | Solo sin gastos; si no, 409 "Tiene N gastos. No se puede eliminar: desactívala con el interruptor." |
| GET | `/monedas` | Todas, la de por defecto primero, con `num_gastos` |
| GET | `/monedas/comunes` | BOB, USD, ARS, CLP, PEN, BRL, EUR |
| POST | `/monedas` | `{codigo, nombre?}` (si no hay nombre, usa el conocido o el código) |
| PATCH | `/monedas/{codigo}` | `{nombre?, activo?}`; la de por defecto no se desactiva (409) |
| POST | `/monedas/{codigo}/por-defecto` | La marca por defecto y la activa |
| DELETE | `/monedas/{codigo}` | Solo sin gastos y nunca la de por defecto (409) |
| GET | `/gastos?desde&hasta&medio_pago_id&tipo` | Filtros de "Mis gastos"; por defecto, este mes. `medio_pago_id=otro` = sin medio. `tipo` = `todos`, `oficina` o `personal` |
| GET | `/gastos/{id}` | Un gasto |
| PUT | `/gastos/{id}` | Crea o edita (idempotente por uuid). 410 si el gasto fue eliminado |
| DELETE | `/gastos/{id}` | Borrado lógico; idempotente (204 aunque ya no exista). Borra la foto del disco |
| POST | `/gastos/{id}/foto` | Multipart, campo `foto`. Guarda `FOTOS_DIR/{yyyy}/{mm}/{id}.jpg` y la miniatura `{id}_min.jpg` (120×120). Repetirla la reemplaza. 413 si pasa de 15 MB, 422 si no es imagen |
| DELETE | `/gastos/{id}/foto` | Quita la foto; idempotente |
| GET | `/gastos/{id}/foto` | La foto (solo con sesión) |
| GET | `/gastos/{id}/foto/miniatura` | La miniatura de 120×120 (solo con sesión) |
| GET | `/export?desde&hasta&medio_pago_id&tipo` | ZIP `gastos_{desde}_{hasta}.zip` con el Excel y la carpeta `fotos/` (mismos filtros que `/gastos`) |

Formato de un gasto (`PUT /gastos/{id}`):

```json
{
  "fecha": "2026-11-30",
  "monto": "85.50",
  "moneda_codigo": "BOB",
  "medio_pago_id": "uuid o null si es «Otro»",
  "es_oficina": true,
  "nota": "Almuerzo con cliente",
  "creado_en": "2026-11-30T13:52:00Z"
}
```

`creado_en` es opcional: es la hora en que se anotó en el celular, para que lo registrado
sin señal quede bien ordenado al subirse. La respuesta agrega `tiene_foto` y `actualizado_en`;
`monto` vuelve como texto con 2 decimales.

### Reglas

- El uuid del gasto lo genera el celular; repetir el mismo PUT no duplica nada.
- Monto > 0 con hasta 2 decimales. Nota de hasta 140 caracteres; obligatoria si el medio es «Otro».
- No se aceptan fechas futuras (hora de Bolivia, con 1 día de margen para viajes en otras zonas horarias).
- Un gasto eliminado no se vuelve a crear con un PUT (410): así un reintento viejo no lo "revive".
- Las FK `ON DELETE RESTRICT` impiden borrar medios o monedas usados por gastos.
  Si un medio o moneda solo tiene gastos *eliminados*, se puede borrar: esos gastos eliminados se purgan.
- Un medio o moneda inactivo sigue apareciendo en la lista (filtros, gastos viejos) y los
  gastos que ya lo usan se pueden seguir editando.
- Export (`services/exportar.py`): el ZIP trae `gastos_{desde}_{hasta}.xlsx` y `fotos/`.
  - Columnas: Fecha, Nota, Medio de pago ("Otro" si no tiene), Últimos 4, Moneda ("Bs", "USD"),
    Monto (número con formato `#,##0.00`), Oficina (Sí/No) y Foto ("Ver foto", hipervínculo
    relativo a `fotos/{fecha}_{id}.jpg`).
  - Filas en orden cronológico (como el estado de cuenta), encabezado congelado y autofiltro.
  - Al final, "Totales por moneda" con De oficina y Personales, sin tipo de cambio. Son
    valores, no fórmulas, para que se vean igual en cualquier visor del celular.
  - Los números y fechas se muestran según la configuración regional de Excel de quien lo
    abre (en una PC de Bolivia: 1.234,50).
  - Los vínculos de las fotos funcionan al descomprimir el ZIP (no abriendo el Excel desde
    dentro del ZIP).
  - Se arma en un archivo temporal que se borra apenas se envía.
- Fotos: el celular ya manda JPEG de 1600 px sin EXIF y se guarda tal cual. Si llega otra
  cosa (PNG, foto enorme, con orientación EXIF) el servidor la normaliza con Pillow. La carpeta
  `{yyyy}/{mm}` sale de la fecha del gasto. En desarrollo las fotos quedan en `data/fotos/`.

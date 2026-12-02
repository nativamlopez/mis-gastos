# Mis gastos

App (PWA) para registrar gastos desde el celular: foto del comprobante, de dónde salió el
dinero, si es de oficina o personal, filtros, totales por moneda y exportación a Excel.

**Todo vive en el celular.** No hay servidor, base de datos externa ni login. Funciona sin
señal. Por eso tiene **copia de seguridad**: un archivo que se guarda fuera del teléfono y se
restaura en cualquier celular.

**App publicada:** <https://nativamlopez.github.io/mis-gastos/>

---

## Usarla en el celular

1. Abre el link en el celular.
   - **iPhone (Safari):** Compartir → **Agregar a inicio**. La primera vez la app lo explica.
   - **Android (Chrome):** menú ⋮ → **Instalar app**.
2. Desde ahí, ábrela siempre con su ícono. Funciona sin señal.
   En iPhone, Safari y la app instalada guardan los datos por separado: usa siempre el ícono.

### Copia de seguridad (importante)

Los gastos y fotos están **solo en ese celular**. Si se pierde, se cambia o el sistema borra
los datos de la app (iPhone puede hacerlo si falta espacio o no se usa por semanas), se pierden.

- **Hacer copia:** en la nota de "Nuevo gasto" o en **Ajustes → Copia de seguridad**. Se arma
  un archivo `mis-gastos-copia_AAAA-MM-DD_HHMM.zip` con todo (gastos, fotos, medios de pago y
  monedas). Guárdalo fuera del celular: Drive, correo o WhatsApp.
- **Recordatorio:** la pantalla de inicio siempre muestra cuándo fue la última copia. Se
  pone en ámbar si hay cambios sin respaldar y pasó más de un día (o nunca se hizo).
- **Restaurar:** Ajustes → **Restaurar una copia** → elegir el `.zip`. Reemplaza lo que haya
  en ese celular por el contenido de la copia (pide confirmación).

### Exportar a Excel

"Mis gastos" → **Excel** arma, en el propio celular, `gastos_{desde}_{hasta}.zip` con los
filtros activos:

- `gastos_{desde}_{hasta}.xlsx`: Fecha, Nota, Medio de pago, Últimos 4, Moneda, Monto (número
  con 2 decimales), Oficina (Sí/No) y Foto (vínculo a `fotos/...`). Encabezado congelado,
  autofiltro y, al final, totales por moneda separados en oficina y personal.
- `fotos/`: las fotos del período. Los vínculos funcionan al descomprimir el ZIP.

Al terminar aparece una hoja con **Compartir** y **Descargar**. Chrome no permite compartir
ZIP desde una página web: ahí se descarga el ZIP o se comparte solo la planilla en CSV (sin fotos).

---

## Desarrollo

Requisitos: Node 22 o superior.

```powershell
cd frontend
npm install
npm run dev
```

Abre <http://localhost:5190>. Otros comandos (en `frontend/`):

| Comando | Qué hace |
|---|---|
| `npm test` | Tests (vitest): catálogos, gastos con fotos, Excel, copia y restauración |
| `npm run build` | Revisa los tipos y compila en `dist/` (ruta `/mis-gastos/`) |
| `npm run preview` | Sirve la compilación en <http://localhost:5191/mis-gastos/>, con service worker |
| `npm run dev:red` | Igual que `dev`, accesible desde el celular en la misma Wi-Fi |

### Publicación

Cada push a `master` ejecuta `.github/workflows/publicar.yml`: tests, compilación y
publicación en GitHub Pages. Para publicarla en otra ruta o dominio, compila con la variable
`BASE` (por ejemplo `BASE=/`).

Una sola vez, en GitHub: **Settings → Pages → Source: GitHub Actions**.

### Estructura

```
frontend/src/
  datos/
    bd.ts            IndexedDB del celular: gastos, medios, monedas, fotos, miniaturas
    gastos.ts        guardar, editar, eliminar y listar gastos (con foto y miniatura)
    catalogos.tsx    medios de pago y monedas (reglas de Ajustes)
    exportar.ts      Excel (exceljs) + ZIP (fflate), generados en el celular
    respaldo.ts      copia de seguridad, restauración y "cambios sin copia"
    archivos.ts      compartir (Web Share API) o descargar
  componentes/       barra inferior, recordatorio de copia, hojas, toast, controles
  pantallas/         Registrar, Mis gastos, Editar gasto, Ajustes, botón Excel
  lib/               formatos (1.234,50), fechas en hora de Bolivia, fotos, rutas
```

- **Fotos:** se comprimen en el celular (lado mayor 1600 px, JPEG 0,7, orientación EXIF
  corregida, sin metadatos) y se guarda aparte una miniatura de 160 px para la lista.
- **Sin señal:** el service worker guarda la app completa (unos 1,3 MB, incluida la librería
  del Excel, que solo se carga al exportar).
- **Datos iniciales:** medios "Efectivo" y "QR / Transferencia"; monedas BOB (por defecto, "Bs") y USD.
- Se pide `navigator.storage.persist()` al guardar el primer gasto, para que el navegador no
  borre los datos.

> Versión anterior con servidor (FastAPI + PostgreSQL + Docker): commit `0013d9e`.

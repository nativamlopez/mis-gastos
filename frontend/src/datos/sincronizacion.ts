import { api, ErrorApi } from '../api/cliente'
import type { Gasto, GastoDatos } from '../api/tipos'
import { abrirBD, type Operacion } from './bd'

// Cola de sincronización.
//
// Cada cambio se guarda primero en el teléfono (IndexedDB) y queda en la cola. La cola se
// sube en orden cuando hay señal: al abrir la app, al volver la conexión, después de cada
// guardado, al volver a la app y cada 60 s si queda algo. No usa Background Sync (iOS no
// lo tiene). Los endpoints son idempotentes por uuid: un reintento nunca duplica nada.

// ---------------- Estado observable (chip "N por subir", nubes de la lista) ----------------

export interface EstadoSincronizacion {
  pendientes: number
  sincronizando: boolean
  /** Sube con cada cambio en los datos locales: las pantallas vuelven a leer. */
  revision: number
}

let estado: EstadoSincronizacion = { pendientes: 0, sincronizando: false, revision: 0 }
const oyentes = new Set<() => void>()

export function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente)
  return () => oyentes.delete(oyente)
}

export function estadoSincronizacion(): EstadoSincronizacion {
  return estado
}

async function avisarCambio(cambios: Partial<EstadoSincronizacion> = {}) {
  const pendientes = await (await abrirBD()).count('cola')
  estado = { ...estado, ...cambios, pendientes, revision: estado.revision + 1 }
  oyentes.forEach((o) => o())
}

// ---------------- Cambios locales ----------------

/** Cambio de foto al guardar. Sin él, la foto queda como estaba. */
export type CambioFoto = { tipo: 'subir'; blob: Blob } | { tipo: 'quitar' }

/** Guarda (crea o edita) un gasto en el teléfono, con su foto si la hay, y lo deja en la cola. */
export async function guardarLocal(id: string, datos: GastoDatos, cambioFoto?: CambioFoto): Promise<void> {
  // Se lee antes de abrir la transacción (IndexedDB la cierra si se espera otra cosa en medio).
  const bytes = cambioFoto?.tipo === 'subir' ? await cambioFoto.blob.arrayBuffer() : null
  const bd = await abrirBD()
  const tx = bd.transaction(['gastos', 'cola', 'fotos'], 'readwrite')
  const gastos = tx.objectStore('gastos')
  const cola = tx.objectStore('cola')
  const fotos = tx.objectStore('fotos')
  const [previo, op] = await Promise.all([gastos.get(id), cola.get(id)])
  const ahora = new Date().toISOString()
  const creadoEn = previo?.creado_en ?? datos.creado_en ?? ahora

  let tieneFoto = previo?.tiene_foto ?? false
  let foto = op?.foto // un cambio de foto aún pendiente se mantiene
  if (cambioFoto?.tipo === 'subir' && bytes) {
    await fotos.put({ id, datos: bytes, tipo: cambioFoto.blob.type || 'image/jpeg' })
    tieneFoto = true
    foto = 'subir'
  } else if (cambioFoto?.tipo === 'quitar') {
    await fotos.delete(id)
    tieneFoto = false
    foto = 'quitar'
  }

  await gastos.put({
    id,
    fecha: datos.fecha,
    monto: datos.monto,
    moneda_codigo: datos.moneda_codigo,
    medio_pago_id: datos.medio_pago_id,
    es_oficina: datos.es_oficina,
    nota: datos.nota,
    tiene_foto: tieneFoto,
    creado_en: creadoEn,
    actualizado_en: ahora,
    vistoEn: previo?.vistoEn ?? 0,
  })
  await cola.put({
    id,
    tipo: 'guardar',
    // creado_en siempre viaja: si el primer envío nunca llegó, el servidor lo crea con la hora real.
    datos: { ...datos, creado_en: creadoEn },
    version: (op?.version ?? 0) + 1,
    creada: op?.creada ?? Date.now(),
    intentado: op?.intentado,
    foto,
  })
  await tx.done
  await avisarCambio()
}

/** Elimina un gasto en el teléfono (desaparece de la lista al instante) y deja el borrado en la cola. */
export async function eliminarLocal(id: string): Promise<void> {
  const bd = await abrirBD()
  const tx = bd.transaction(['gastos', 'cola', 'fotos'], 'readwrite')
  const gastos = tx.objectStore('gastos')
  const cola = tx.objectStore('cola')
  const [previo, op] = await Promise.all([gastos.get(id), cola.get(id)])
  await gastos.delete(id)
  await tx.objectStore('fotos').delete(id)
  const nuncaSalio = previo !== undefined && previo.vistoEn === 0 && op?.tipo === 'guardar' && !op.intentado
  if (nuncaSalio) {
    // El servidor nunca lo vio: basta con olvidarlo.
    await cola.delete(id)
  } else {
    await cola.put({
      id,
      tipo: 'eliminar',
      version: (op?.version ?? 0) + 1,
      creada: op?.creada ?? Date.now(),
      intentado: op?.intentado,
    })
  }
  await tx.done
  await avisarCambio()
}

// ---------------- Subida ----------------

let enCurso: Promise<void> | null = null
let repetir = false

/** Sube la cola. Si ya está subiendo, vuelve a pasar al terminar (para lo que llegó mientras). */
export function sincronizar(): Promise<void> {
  if (enCurso) {
    repetir = true
    return enCurso
  }
  enCurso = (async () => {
    await avisarCambio({ sincronizando: true })
    try {
      do {
        repetir = false
        await subirCola()
      } while (repetir)
    } finally {
      enCurso = null
      await avisarCambio({ sincronizando: false })
    }
  })()
  return enCurso
}

async function subirCola(): Promise<void> {
  if (navigator.onLine === false) return // sin red segura: ni se intenta
  const ops = await (await abrirBD()).getAllFromIndex('cola', 'creada')
  for (const op of ops) {
    if ((await subir(op)) === 'parar') return
  }
}

/** Marca que `op` se va a enviar. Devuelve false si cambió o se descartó mientras tanto. */
async function marcarIntentado(op: Operacion): Promise<boolean> {
  const bd = await abrirBD()
  const tx = bd.transaction('cola', 'readwrite')
  const actual = await tx.store.get(op.id)
  const vigente = actual !== undefined && actual.version === op.version
  if (vigente && !actual.intentado) await tx.store.put({ ...actual, intentado: true })
  await tx.done
  return vigente
}

async function subir(op: Operacion): Promise<'seguir' | 'parar'> {
  // Si cambió, la vuelta siguiente sube la versión nueva.
  if (!(await marcarIntentado(op))) return 'seguir'
  try {
    if (op.tipo === 'guardar') {
      // Primero el gasto, después la foto (el servidor necesita el gasto para guardarla).
      let gasto = await api<Gasto>(`/gastos/${op.id}`, { method: 'PUT', body: op.datos })
      if (op.foto === 'subir') gasto = await subirFoto(op.id, gasto)
      if (op.foto === 'quitar') {
        await api<void>(`/gastos/${op.id}/foto`, { method: 'DELETE' })
        gasto = { ...gasto, tiene_foto: false }
      }
      await confirmar(op, gasto)
    } else {
      await api<void>(`/gastos/${op.id}`, { method: 'DELETE' })
      await confirmar(op, null)
    }
    return 'seguir'
  } catch (e) {
    if (!(e instanceof ErrorApi) || e.transitorio) return 'parar' // sin señal: se reintenta después
    if (e.status === 401) return 'parar' // sesión vencida: la app muestra el login y luego sigue
    if (e.status === 410) {
      await confirmar(op, null) // ya estaba eliminado en el servidor
      return 'seguir'
    }
    await marcarError(op, e.message) // dato rechazado: queda pendiente hasta que se corrija
    return 'seguir'
  }
}

async function subirFoto(id: string, gasto: Gasto): Promise<Gasto> {
  const foto = await (await abrirBD()).get('fotos', id)
  if (!foto) return gasto
  const formulario = new FormData()
  formulario.append('foto', new Blob([foto.datos], { type: foto.tipo }), `${id}.jpg`)
  return api<Gasto>(`/gastos/${id}/foto`, { method: 'POST', formData: formulario })
}

/**
 * El servidor aceptó `op`. Solo la quita de la cola si no hubo otro cambio local mientras
 * tanto; en ese caso también borra la foto del teléfono (ya está en el servidor).
 */
async function confirmar(op: Operacion, delServidor: Gasto | null): Promise<void> {
  const bd = await abrirBD()
  const tx = bd.transaction(['gastos', 'cola', 'fotos'], 'readwrite')
  const gastos = tx.objectStore('gastos')
  const cola = tx.objectStore('cola')
  const actual = await cola.get(op.id)
  const hayCambioNuevo = actual !== undefined && actual.version !== op.version

  if (!hayCambioNuevo) {
    await cola.delete(op.id)
    await tx.objectStore('fotos').delete(op.id)
    if (delServidor) await gastos.put({ ...delServidor, vistoEn: Date.now() })
    else await gastos.delete(op.id)
  }
  await tx.done
  await avisarCambio()
}

async function marcarError(op: Operacion, mensaje: string): Promise<void> {
  const bd = await abrirBD()
  const tx = bd.transaction('cola', 'readwrite')
  const actual = await tx.store.get(op.id)
  if (actual && actual.version === op.version) await tx.store.put({ ...actual, error: mensaje })
  await tx.done
  await avisarCambio()
}

// ---------------- Disparadores ----------------

const CADA = 60_000

/** Arranca la sincronización automática. Devuelve la función para detenerla. */
export function iniciarSincronizacion(): () => void {
  const sincronizarYa = () => void sincronizar()
  const alVolver = () => {
    if (document.visibilityState === 'visible') sincronizarYa()
  }
  const reloj = window.setInterval(() => {
    if (estado.pendientes > 0) sincronizarYa()
  }, CADA)

  window.addEventListener('online', sincronizarYa)
  document.addEventListener('visibilitychange', alVolver)
  sincronizarYa() // al abrir la app

  return () => {
    window.clearInterval(reloj)
    window.removeEventListener('online', sincronizarYa)
    document.removeEventListener('visibilitychange', alVolver)
  }
}

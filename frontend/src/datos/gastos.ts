import { api, ErrorApi } from '../api/cliente'
import type { Gasto, GastoDatos, TipoGasto } from '../api/tipos'
import { abrirBD, type BD, type GastoLocal, type Operacion } from './bd'
import { eliminarLocal, guardarLocal, sincronizar, type CambioFoto } from './sincronizacion'

export type { CambioFoto }

// Punto único de acceso a los gastos para las pantallas.
// Todo se lee y escribe en el teléfono; el servidor se consulta cuando hay señal.

export interface FiltroGastos {
  desde: string
  hasta: string
  medioPagoId: string // '' = todas; 'otro' = sin medio
  tipo: TipoGasto
}

/** Gasto tal como lo muestra la app. */
export interface GastoVista extends Gasto {
  pendiente: boolean // todavía no está en el servidor (o tiene un cambio sin subir)
  error?: string // el servidor lo rechazó: hay que corregirlo
  fotoLocal?: Blob // foto que todavía no se subió (si no, la foto se pide al servidor)
}

export async function guardarGasto(id: string, datos: GastoDatos, cambioFoto?: CambioFoto): Promise<void> {
  await guardarLocal(id, datos, cambioFoto)
  void sincronizar()
  void pedirAlmacenamientoPersistente()
}

export async function eliminarGasto(id: string): Promise<void> {
  await eliminarLocal(id)
  void sincronizar()
}

/**
 * Gastos del filtro. Con señal, trae la lista del servidor y actualiza la copia local;
 * sin señal, muestra lo que hay en el teléfono (`sinConexion: true`). Lo pendiente siempre aparece.
 */
export async function listarGastos(
  filtro: FiltroGastos,
  signal?: AbortSignal,
): Promise<{ gastos: GastoVista[]; sinConexion: boolean }> {
  const inicio = Date.now()
  let sinConexion = false
  try {
    const params = new URLSearchParams({ desde: filtro.desde, hasta: filtro.hasta, tipo: filtro.tipo })
    if (filtro.medioPagoId) params.set('medio_pago_id', filtro.medioPagoId)
    const delServidor = await api<Gasto[]>(`/gastos?${params}`, { signal })
    await actualizarCopiaLocal(filtro, delServidor, inicio)
  } catch (e) {
    if (e instanceof ErrorApi && e.transitorio) sinConexion = true
    else throw e
  }
  return { gastos: await leerGastosLocales(filtro), sinConexion }
}

/** Solo la copia del teléfono (para refrescar la lista cuando avanza la sincronización). */
export async function leerGastosLocales(filtro: FiltroGastos): Promise<GastoVista[]> {
  const bd = await abrirBD()
  const [enRango, cola] = await Promise.all([
    bd.getAllFromIndex('gastos', 'fecha', IDBKeyRange.bound(filtro.desde, filtro.hasta)),
    bd.getAll('cola'),
  ])
  const ops = new Map(cola.map((op) => [op.id, op]))
  const visibles = enRango
    .filter((g) => cumpleFiltro(g, filtro))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en))
  return Promise.all(visibles.map((g) => aVista(bd, g, ops.get(g.id))))
}

/** Un gasto para editar: primero del teléfono; si no está, del servidor. */
export async function obtenerGasto(id: string, signal?: AbortSignal): Promise<GastoVista> {
  const bd = await abrirBD()
  const [local, op] = await Promise.all([bd.get('gastos', id), bd.get('cola', id)])
  if (local) return aVista(bd, local, op)
  if (op?.tipo === 'eliminar') throw new ErrorApi(404, 'Este gasto ya no existe.')
  const g = await api<Gasto>(`/gastos/${id}`, { signal })
  await bd.put('gastos', { ...g, vistoEn: Date.now() })
  return { ...g, pendiente: false }
}

// Mismo Blob mientras la foto pendiente no cambie: así la miniatura no parpadea al refrescar.
let blobs = new Map<string, Blob>()

async function aVista(bd: BD, local: GastoLocal, op: Operacion | undefined): Promise<GastoVista> {
  const { vistoEn: _, ...g } = local
  const vista: GastoVista = { ...g, pendiente: op !== undefined, error: op?.error }
  if (op?.foto === 'subir') {
    const clave = `${op.id}:${op.version}`
    let blob = blobs.get(clave)
    if (!blob) {
      const foto = await bd.get('fotos', op.id)
      if (foto) {
        blob = new Blob([foto.datos], { type: foto.tipo })
        blobs = new Map([...blobs].filter(([k]) => !k.startsWith(`${op.id}:`)))
        blobs.set(clave, blob)
      }
    }
    vista.fotoLocal = blob
  }
  return vista
}

function cumpleFiltro(g: Gasto, f: FiltroGastos): boolean {
  if (g.fecha < f.desde || g.fecha > f.hasta) return false
  if (f.medioPagoId === 'otro' && g.medio_pago_id !== null) return false
  if (f.medioPagoId && f.medioPagoId !== 'otro' && g.medio_pago_id !== f.medioPagoId) return false
  if (f.tipo === 'oficina' && !g.es_oficina) return false
  if (f.tipo === 'personal' && g.es_oficina) return false
  return true
}

/**
 * Deja la copia local igual a lo que dijo el servidor para ese filtro, sin tocar:
 * - lo que tiene cambios pendientes (manda la versión del teléfono), ni
 * - lo confirmado después de que empezó la consulta (la respuesta podría ser más vieja).
 */
async function actualizarCopiaLocal(filtro: FiltroGastos, delServidor: Gasto[], inicio: number) {
  const bd = await abrirBD()
  const tx = bd.transaction(['gastos', 'cola'], 'readwrite')
  const gastos = tx.objectStore('gastos')
  const pendientes = new Set(await tx.objectStore('cola').getAllKeys())
  const locales = await gastos.index('fecha').getAll(IDBKeyRange.bound(filtro.desde, filtro.hasta))
  const porId = new Map(locales.map((g) => [g.id, g]))
  const intocable = (g: GastoLocal | undefined) =>
    g !== undefined && (pendientes.has(g.id) || g.vistoEn > inicio)

  for (const g of delServidor) {
    if (pendientes.has(g.id)) continue
    const local = porId.get(g.id) ?? (await gastos.get(g.id)) // pudo cambiar de fecha
    if (!intocable(local)) await gastos.put({ ...g, vistoEn: inicio })
  }
  const enServidor = new Set(delServidor.map((g) => g.id))
  for (const local of locales) {
    // Ya no está en el servidor (se eliminó o dejó de cumplir el filtro): fuera de la copia.
    if (cumpleFiltro(local, filtro) && !enServidor.has(local.id) && local.vistoEn > 0 && !intocable(local)) {
      await gastos.delete(local.id)
    }
  }
  await tx.done
}

let persistenciaPedida = false

/** Pide al navegador que no borre los datos locales (iOS los puede limpiar si falta espacio). */
async function pedirAlmacenamientoPersistente() {
  if (persistenciaPedida || !navigator.storage?.persist) return
  persistenciaPedida = true
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    // no disponible: no es grave
  }
}

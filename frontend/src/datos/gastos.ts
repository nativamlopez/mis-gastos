import { ErrorApp } from '../lib/errores'
import { abrirBD, registrarCambio, type BD } from './bd'
import type { Gasto, GastoDatos, TipoGasto } from './tipos'

// Gastos guardados en el celular, con su foto y miniatura.

export interface FiltroGastos {
  desde: string
  hasta: string
  medioPagoId: string // '' = todas; 'otro' = sin medio
  tipo: TipoGasto
}

/** Gasto tal como lo muestra la app. */
export interface GastoVista extends Gasto {
  miniatura?: Blob // 160 px, para la lista
  foto?: Blob // completa, solo en obtenerGasto
}

/** Cambio de foto al guardar. Sin él, la foto queda como estaba. */
export type CambioFoto = { tipo: 'poner'; foto: Blob; miniatura: Blob } | { tipo: 'quitar' }

export async function guardarGasto(id: string, datos: GastoDatos, cambioFoto?: CambioFoto): Promise<void> {
  // Los bytes se leen antes de abrir la transacción (IndexedDB la cierra si se espera otra cosa).
  const bytes =
    cambioFoto?.tipo === 'poner'
      ? await Promise.all([cambioFoto.foto.arrayBuffer(), cambioFoto.miniatura.arrayBuffer()])
      : null
  const bd = await abrirBD()
  const tx = bd.transaction(['gastos', 'fotos', 'miniaturas'], 'readwrite')
  const previo = await tx.objectStore('gastos').get(id)
  const ahora = new Date().toISOString()

  let tieneFoto = previo?.tiene_foto ?? false
  if (cambioFoto?.tipo === 'poner' && bytes) {
    await tx.objectStore('fotos').put({ id, datos: bytes[0], tipo: 'image/jpeg' })
    await tx.objectStore('miniaturas').put({ id, datos: bytes[1], tipo: 'image/jpeg' })
    tieneFoto = true
  } else if (cambioFoto?.tipo === 'quitar') {
    await tx.objectStore('fotos').delete(id)
    await tx.objectStore('miniaturas').delete(id)
    tieneFoto = false
  }

  await tx.objectStore('gastos').put({
    id,
    fecha: datos.fecha,
    monto: datos.monto,
    moneda_codigo: datos.moneda_codigo,
    medio_pago_id: datos.medio_pago_id,
    es_oficina: datos.es_oficina,
    nota: datos.nota,
    tiene_foto: tieneFoto,
    creado_en: previo?.creado_en ?? ahora,
    actualizado_en: ahora,
  })
  await tx.done
  await registrarCambio()
  void pedirAlmacenamientoPersistente()
}

export async function eliminarGasto(id: string): Promise<void> {
  const bd = await abrirBD()
  const tx = bd.transaction(['gastos', 'fotos', 'miniaturas'], 'readwrite')
  await Promise.all([
    tx.objectStore('gastos').delete(id),
    tx.objectStore('fotos').delete(id),
    tx.objectStore('miniaturas').delete(id),
  ])
  await tx.done
  await registrarCambio()
}

/** Gastos del filtro, del más reciente al más antiguo, con su miniatura. */
export async function listarGastos(filtro: FiltroGastos): Promise<GastoVista[]> {
  const bd = await abrirBD()
  const enRango = await bd.getAllFromIndex('gastos', 'fecha', IDBKeyRange.bound(filtro.desde, filtro.hasta))
  const visibles = enRango
    .filter((g) => cumpleFiltro(g, filtro))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en))
  return Promise.all(visibles.map((g) => conMiniatura(bd, g)))
}

/** Gastos del filtro en orden cronológico (para el Excel), con la foto completa. */
export async function gastosParaExportar(filtro: FiltroGastos): Promise<(Gasto & { foto?: Blob })[]> {
  const bd = await abrirBD()
  const enRango = await bd.getAllFromIndex('gastos', 'fecha', IDBKeyRange.bound(filtro.desde, filtro.hasta))
  const visibles = enRango
    .filter((g) => cumpleFiltro(g, filtro))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creado_en.localeCompare(b.creado_en))
  return Promise.all(
    visibles.map(async (g) => {
      const foto = g.tiene_foto ? await bd.get('fotos', g.id) : undefined
      return foto ? { ...g, foto: new Blob([foto.datos], { type: foto.tipo }) } : g
    }),
  )
}

/** Un gasto para editar, con su foto completa. */
export async function obtenerGasto(id: string): Promise<GastoVista> {
  const bd = await abrirBD()
  const gasto = await bd.get('gastos', id)
  if (!gasto) throw new ErrorApp('Este gasto ya no existe.')
  const vista = await conMiniatura(bd, gasto)
  const foto = gasto.tiene_foto ? await bd.get('fotos', id) : undefined
  if (foto) vista.foto = new Blob([foto.datos], { type: foto.tipo })
  return vista
}

export function cumpleFiltro(g: Gasto, f: FiltroGastos): boolean {
  if (g.fecha < f.desde || g.fecha > f.hasta) return false
  if (f.medioPagoId === 'otro' && g.medio_pago_id !== null) return false
  if (f.medioPagoId && f.medioPagoId !== 'otro' && g.medio_pago_id !== f.medioPagoId) return false
  if (f.tipo === 'oficina' && !g.es_oficina) return false
  if (f.tipo === 'personal' && g.es_oficina) return false
  return true
}

// Mismo Blob mientras el gasto no cambie: así la miniatura no parpadea al refrescar la lista.
let miniaturas = new Map<string, Blob>()

async function conMiniatura(bd: BD, gasto: Gasto): Promise<GastoVista> {
  if (!gasto.tiene_foto) return { ...gasto }
  const clave = `${gasto.id}:${gasto.actualizado_en}`
  let blob = miniaturas.get(clave)
  if (!blob) {
    const guardada = await bd.get('miniaturas', gasto.id)
    if (guardada) {
      blob = new Blob([guardada.datos], { type: guardada.tipo })
      miniaturas = new Map([...miniaturas].filter(([k]) => !k.startsWith(`${gasto.id}:`)))
      miniaturas.set(clave, blob)
    }
  }
  return { ...gasto, miniatura: blob }
}

let persistenciaPedida = false

/** Pide al navegador que no borre los datos del celular (iOS los puede limpiar si falta espacio). */
export async function pedirAlmacenamientoPersistente() {
  if (persistenciaPedida || !navigator.storage?.persist) return
  persistenciaPedida = true
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    // no disponible: no es grave
  }
}

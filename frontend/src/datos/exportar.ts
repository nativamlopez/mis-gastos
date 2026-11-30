import { apiArchivo, ErrorApi } from '../api/cliente'
import type { FiltroGastos } from './gastos'

// Exportar: el servidor arma un ZIP con el Excel y las fotos del período (mismos filtros
// que "Mis gastos"). En el celular se comparte con la Web Share API; si no se puede, se descarga.

export async function prepararExport(filtro: FiltroGastos): Promise<File> {
  const params = new URLSearchParams({ desde: filtro.desde, hasta: filtro.hasta, tipo: filtro.tipo })
  if (filtro.medioPagoId) params.set('medio_pago_id', filtro.medioPagoId)
  try {
    return await apiArchivo(`/export?${params}`, `gastos_${filtro.desde}_${filtro.hasta}.zip`)
  } catch (e) {
    if (e instanceof ErrorApi && e.transitorio) {
      throw new ErrorApi(e.status, 'Para exportar se necesita conexión. Intenta cuando tengas señal.')
    }
    throw e
  }
}

export type Entrega = 'compartido' | 'descargado' | 'cancelado' | 'necesita-toque'

/** En el celular, Web Share API (si el navegador acepta el archivo); si no, descarga normal. */
export function puedeCompartir(archivo: File): boolean {
  return (
    window.matchMedia('(pointer: coarse)').matches &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [archivo] })
  )
}

export async function entregar(archivo: File): Promise<Entrega> {
  if (puedeCompartir(archivo)) {
    try {
      await navigator.share({ files: [archivo], title: archivo.name })
      return 'compartido'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado' // cerró el menú
      // Safari pide que compartir salga de un toque reciente; preparar el ZIP tomó tiempo.
      if (e instanceof DOMException && e.name === 'NotAllowedError') return 'necesita-toque'
      // cualquier otro problema: se descarga
    }
  }
  descargar(archivo)
  return 'descargado'
}

export function descargar(archivo: File) {
  const url = URL.createObjectURL(archivo)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = archivo.name
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function tamanoLegible(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

// Entregar un archivo generado en el celular (Excel o copia de seguridad):
// en el celular se comparte con la Web Share API; si no se puede, se descarga.

export type Entrega = 'compartido' | 'descargado' | 'cancelado' | 'necesita-toque'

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
      // Safari pide que compartir salga de un toque reciente; preparar el archivo tomó tiempo.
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

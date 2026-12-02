// Compartir o descargar un archivo generado en el celular (Excel o copia de seguridad).
//
// Cada navegador decide qué archivos deja compartir desde una página web: Chrome no acepta
// ZIP ni XLSX (sí CSV). Por eso siempre se pregunta antes con canShare().

export type Compartido = 'compartido' | 'cancelado' | 'fallo'

export function puedeCompartir(archivo: File): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [archivo] })
}

/** Abre el menú de compartir. Debe llamarse directamente desde un toque. */
export async function compartir(archivo: File): Promise<Compartido> {
  try {
    await navigator.share({ files: [archivo], title: archivo.name })
    return 'compartido'
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelado' : 'fallo'
  }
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

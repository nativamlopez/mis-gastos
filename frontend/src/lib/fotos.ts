// Compresión de la foto del comprobante en el teléfono, antes de guardarla:
// lado mayor de 1600 px, JPEG con calidad 0,7 (unos 300 KB) y orientación EXIF corregida.
// Al redibujar en un canvas también se eliminan los metadatos (ubicación GPS, modelo, etc.).

const LADO_MAXIMO = 1600
const CALIDAD = 0.7

interface Decodificada {
  fuente: CanvasImageSource
  ancho: number
  alto: number
  liberar: () => void
}

const LADO_MINIATURA = 160

/** Devuelve la foto comprimida y una miniatura cuadrada de 160 px (para la lista). */
export async function comprimirFoto(archivo: Blob): Promise<{ foto: Blob; miniatura: Blob }> {
  const { fuente, ancho, alto, liberar } = await decodificar(archivo)
  try {
    const escala = Math.min(1, LADO_MAXIMO / Math.max(ancho, alto))
    const foto = await dibujar(fuente, Math.round(ancho * escala), Math.round(alto * escala), 0, 0, ancho, alto, CALIDAD)
    // Miniatura: recorte cuadrado del centro.
    const lado = Math.min(ancho, alto)
    const miniatura = await dibujar(
      fuente, LADO_MINIATURA, LADO_MINIATURA, (ancho - lado) / 2, (alto - lado) / 2, lado, lado, 0.75,
    )
    return { foto, miniatura }
  } finally {
    liberar()
  }
}

async function dibujar(
  fuente: CanvasImageSource,
  anchoFinal: number,
  altoFinal: number,
  sx: number,
  sy: number,
  sAncho: number,
  sAlto: number,
  calidad: number,
): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = anchoFinal
  canvas.height = altoFinal
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo procesar la foto.')
  ctx.fillStyle = '#fff' // por si es un PNG con transparencia
  ctx.fillRect(0, 0, anchoFinal, altoFinal)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(fuente, sx, sy, sAncho, sAlto, 0, 0, anchoFinal, altoFinal)
  const blob = await new Promise<Blob | null>((listo) => canvas.toBlob(listo, 'image/jpeg', calidad))
  canvas.width = canvas.height = 0 // iOS libera la memoria del canvas
  if (!blob) throw new Error('No se pudo procesar la foto.')
  return blob
}

/**
 * Los navegadores actuales aplican la orientación EXIF al decodificar (createImageBitmap con
 * imageOrientation 'from-image' y también <img>), así que el canvas ya recibe la foto derecha.
 */
async function decodificar(archivo: Blob): Promise<Decodificada> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
      return { fuente: bitmap, ancho: bitmap.width, alto: bitmap.height, liberar: () => bitmap.close() }
    } catch {
      // algunos navegadores no decodifican ciertos formatos así: se intenta con <img>
    }
  }
  const url = URL.createObjectURL(archivo)
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('No se pudo leer la foto. Intenta de nuevo.')
  }
  return { fuente: img, ancho: img.naturalWidth, alto: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) }
}

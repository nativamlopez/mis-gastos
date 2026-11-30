export class ErrorApi extends Error {
  readonly status: number

  constructor(status: number, mensaje: string) {
    super(mensaje)
    this.status = status
  }

  /**
   * true si el problema es pasajero: sin señal (0) o el servidor no responde (5xx, p. ej.
   * 502 cuando el backend está caído detrás de nginx). Se puede reintentar más tarde.
   */
  get transitorio(): boolean {
    return this.status === 0 || this.status >= 500
  }
}

let alPerderSesion: (() => void) | null = null

/** Se llama cuando el servidor responde 401 (la sesión venció o no existe). */
export function alPerderLaSesion(fn: () => void) {
  alPerderSesion = fn
}

interface Opciones {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown // se envía como JSON
  formData?: FormData // se envía como multipart (fotos)
  signal?: AbortSignal
}

export async function api<T>(ruta: string, opciones: Opciones = {}): Promise<T> {
  const respuesta = await pedir(ruta, opciones)
  if (respuesta.status === 204) return undefined as T
  return (await respuesta.json()) as T
}

/** Descarga un archivo (p. ej. el ZIP del export) con el nombre que manda el servidor. */
export async function apiArchivo(ruta: string, nombrePorDefecto: string, signal?: AbortSignal): Promise<File> {
  const respuesta = await pedir(ruta, { signal })
  const disposicion = respuesta.headers.get('Content-Disposition') ?? ''
  const nombre = disposicion.match(/filename="?([^";]+)"?/)?.[1] ?? nombrePorDefecto
  const blob = await respuesta.blob()
  return new File([blob], nombre, { type: blob.type || 'application/octet-stream' })
}

async function pedir(ruta: string, { method = 'GET', body, formData, signal }: Opciones): Promise<Response> {
  let respuesta: Response
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: formData ?? (body === undefined ? undefined : JSON.stringify(body)),
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ErrorApi(0, 'Sin conexión. Revisa tu señal e intenta de nuevo.')
  }

  if (respuesta.status === 401 && ruta !== '/auth/login') alPerderSesion?.()

  if (!respuesta.ok) {
    let mensaje =
      respuesta.status >= 500
        ? 'El servidor no responde. Intenta más tarde.'
        : 'Algo salió mal. Intenta de nuevo.'
    try {
      const datos = await respuesta.json()
      if (typeof datos?.detail === 'string') mensaje = datos.detail
    } catch {
      // respuesta sin JSON (p. ej. un proxy caído)
    }
    throw new ErrorApi(respuesta.status, mensaje)
  }
  return respuesta
}

export function mensajeDeError(e: unknown): string {
  return e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.'
}

/** Error con un mensaje listo para mostrar al usuario. */
export class ErrorApp extends Error {}

/** No se puede eliminar porque tiene gastos (el mensaje dice cuántos). */
export class EnUso extends ErrorApp {}

export function mensajeDeError(e: unknown): string {
  return e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.'
}

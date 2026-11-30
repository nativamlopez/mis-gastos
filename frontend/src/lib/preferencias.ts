// Moneda y medio de pago usados la última vez (para dejarlos seleccionados en Registrar).

const CLAVE = 'mis-gastos:ultimo-usado'

export interface UltimoUsado {
  moneda?: string
  medio?: string // id del medio o "otro"
}

export function leerUltimoUsado(): UltimoUsado {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as UltimoUsado
  } catch {
    return {}
  }
}

export function guardarUltimoUsado(valor: UltimoUsado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(valor))
  } catch {
    // modo privado o almacenamiento lleno: no es grave
  }
}

// Montos: la API usa texto "1234.50"; en pantalla se muestra "1.234,50".
// Las sumas se hacen en centavos (enteros) para no arrastrar errores de punto flotante.

export function formatearMonto(monto: string): string {
  const [entero, decimales = ''] = monto.split('.')
  const conPuntos = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${conPuntos},${(decimales + '00').slice(0, 2)}`
}

export function aCentavos(monto: string): number {
  const [entero, decimales = ''] = monto.split('.')
  return Number(entero) * 100 + Number((decimales + '00').slice(0, 2))
}

export function deCentavos(centavos: number): string {
  const entero = Math.floor(centavos / 100)
  const resto = String(centavos % 100).padStart(2, '0')
  return `${entero}.${resto}`
}

const MAX_DIGITOS_ENTEROS = 10 // numeric(12,2)

/**
 * Convierte lo que escribe el usuario a "1234.50". Acepta coma o punto como decimal:
 * "85,5" "85.50" "1.234,50" "1,234.50" "1500". Un único separador seguido de exactamente
 * 3 cifras se toma como separador de miles ("1.500" = 1500).
 * Devuelve null si no es un monto válido mayor que 0.
 */
export function parsearMonto(texto: string): string | null {
  const t = texto.replace(/\s/g, '')
  if (!t || !/^[\d.,]+$/.test(t)) return null

  const ultimo = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','))
  let entero = t
  let decimales = ''
  if (ultimo >= 0) {
    const separador = t[ultimo]
    const antes = t.slice(0, ultimo)
    const despues = t.slice(ultimo + 1)
    const hayOtros = /[.,]/.test(antes)
    if (hayOtros && antes.includes(separador)) {
      entero = t.replace(/[.,]/g, '') // "1.234.567": todos son de miles
    } else if (hayOtros) {
      entero = antes.replace(/[.,]/g, '') // "1.234,50": el último es el decimal
      decimales = despues
    } else if (despues.length === 3 && antes !== '' && antes !== '0') {
      entero = antes + despues // "1.500"
    } else {
      entero = antes
      decimales = despues
    }
  }

  if (decimales.length > 2 || !/^\d*$/.test(entero) || !/^\d*$/.test(decimales)) return null
  entero = entero.replace(/^0+(?=\d)/, '') || '0'
  if (entero.length > MAX_DIGITOS_ENTEROS) return null
  const resultado = `${entero}.${decimales.padEnd(2, '0')}`
  return aCentavos(resultado) > 0 ? resultado : null
}

export function etiquetaMedio(nombre: string, ultimos4: string | null): string {
  return ultimos4 ? `${nombre} ···${ultimos4}` : nombre
}

export function cantidadGastos(n: number): string {
  if (n === 0) return 'sin gastos'
  return n === 1 ? '1 gasto' : `${n} gastos`
}

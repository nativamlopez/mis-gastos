// Fechas en formato ISO "YYYY-MM-DD", siempre en hora de Bolivia.

const ZONA = 'America/La_Paz'
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

function partesAhora(): Record<string, string> {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  return Object.fromEntries(partes.map((p) => [p.type, p.value]))
}

export function hoyISO(): string {
  const p = partesAhora()
  return `${p.year}-${p.month}-${p.day}`
}

export function horaActual(): string {
  const p = partesAhora()
  return `${p.hour}:${p.minute}`
}

function leer(iso: string): { a: number; m: number; d: number } {
  const [a, m, d] = iso.split('-').map(Number)
  return { a, m, d }
}

function aISO(a: number, m: number, d: number): string {
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function sumarDias(iso: string, dias: number): string {
  const { a, m, d } = leer(iso)
  const f = new Date(Date.UTC(a, m - 1, d + dias))
  return aISO(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate())
}

/** "30 nov" (con año si no es el año actual: "30 nov 2025"). */
export function fechaCorta(iso: string): string {
  const { a, m, d } = leer(iso)
  const anioActual = leer(hoyISO()).a
  return a === anioActual ? `${d} ${MESES[m - 1]}` : `${d} ${MESES[m - 1]} ${a}`
}

/** "Hoy, 30 nov" · "Ayer, 29 nov" · "Lun, 25 nov". */
export function fechaConDia(iso: string): string {
  const hoy = hoyISO()
  if (iso === hoy) return `Hoy, ${fechaCorta(iso)}`
  if (iso === sumarDias(hoy, -1)) return `Ayer, ${fechaCorta(iso)}`
  const { a, m, d } = leer(iso)
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
  return `${dia}, ${fechaCorta(iso)}`
}

/** Primer y último día del mes de `iso`, desplazado `meses` (−1 = mes pasado). */
export function rangoMes(iso: string, meses = 0): { desde: string; hasta: string } {
  const { a, m } = leer(iso)
  const inicio = new Date(Date.UTC(a, m - 1 + meses, 1))
  const fin = new Date(Date.UTC(a, m + meses, 0))
  return {
    desde: aISO(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 1),
    hasta: aISO(fin.getUTCFullYear(), fin.getUTCMonth() + 1, fin.getUTCDate()),
  }
}

/** "28 oct – 3 nov". */
export function etiquetaRango(desde: string, hasta: string): string {
  return desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`
}

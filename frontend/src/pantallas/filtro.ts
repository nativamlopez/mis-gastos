import type { TipoGasto } from '../datos/tipos'
import type { FiltroGastos } from '../datos/gastos'
import { etiquetaRango, hoyISO, rangoMes } from '../lib/fechas'

export type Periodo = 'este' | 'pasado' | 'elegir'

/** Estado de los filtros de "Mis gastos". "Este mes" y "Mes pasado" se calculan al usarse. */
export interface FiltroPantalla {
  periodo: Periodo
  desde: string // solo para "elegir"
  hasta: string
  medioPagoId: string
  tipo: TipoGasto
}

export function filtroInicial(): FiltroPantalla {
  const { desde, hasta } = rangoMes(hoyISO())
  return { periodo: 'este', desde, hasta, medioPagoId: '', tipo: 'todos' }
}

export function rangoDelPeriodo(f: Pick<FiltroPantalla, 'periodo' | 'desde' | 'hasta'>) {
  if (f.periodo === 'este') return rangoMes(hoyISO())
  if (f.periodo === 'pasado') return rangoMes(hoyISO(), -1)
  return { desde: f.desde, hasta: f.hasta }
}

export function aFiltroGastos(f: FiltroPantalla): FiltroGastos {
  return { ...rangoDelPeriodo(f), medioPagoId: f.medioPagoId, tipo: f.tipo }
}

export function etiquetaPeriodo(f: FiltroPantalla): string {
  if (f.periodo === 'este') return 'Este mes'
  if (f.periodo === 'pasado') return 'Mes pasado'
  return etiquetaRango(f.desde, f.hasta)
}

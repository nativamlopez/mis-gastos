import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, mensajeDeError } from '../api/cliente'
import type { MedioPago, Moneda, MonedaComun } from '../api/tipos'
import { guardarKV, leerKV } from './bd'

// Medios de pago y monedas: los usan Registrar, Mis gastos y Ajustes.
// Se guarda una copia en el teléfono para poder registrar gastos sin señal.

const CLAVE = 'catalogos'

interface Copia {
  medios: MedioPago[]
  monedas: Moneda[]
}

interface Catalogos {
  medios: MedioPago[]
  monedas: Moneda[]
  estado: 'cargando' | 'listo' | 'error'
  error: string
  recargar: () => Promise<void>
}

const Contexto = createContext<Catalogos | null>(null)

export function CatalogosProvider({ children }: { children: ReactNode }) {
  const [medios, setMedios] = useState<MedioPago[]>([])
  const [monedas, setMonedas] = useState<Moneda[]>([])
  const [estado, setEstado] = useState<Catalogos['estado']>('cargando')
  const [error, setError] = useState('')

  const recargar = useCallback(async () => {
    try {
      const [m, mo] = await Promise.all([
        api<MedioPago[]>('/medios-pago'),
        api<Moneda[]>('/monedas'),
      ])
      setMedios(m)
      setMonedas(mo)
      setEstado('listo')
      setError('')
      await guardarKV(CLAVE, { medios: m, monedas: mo } satisfies Copia)
    } catch (e) {
      // Sin señal: si hay copia en el teléfono se sigue usando.
      setError(mensajeDeError(e))
      setEstado((anterior) => (anterior === 'listo' ? 'listo' : 'error'))
    }
  }, [])

  useEffect(() => {
    let vigente = true
    void (async () => {
      const copia = await leerKV<Copia>(CLAVE).catch(() => undefined)
      if (vigente && copia) {
        setMedios(copia.medios)
        setMonedas(copia.monedas)
        setEstado('listo')
      }
      await recargar()
    })()
    return () => {
      vigente = false
    }
  }, [recargar])

  const valor = useMemo(
    () => ({ medios, monedas, estado, error, recargar }),
    [medios, monedas, estado, error, recargar],
  )
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export function useCatalogos(): Catalogos {
  const valor = useContext(Contexto)
  if (!valor) throw new Error('useCatalogos fuera de CatalogosProvider')
  return valor
}

// --- Operaciones de Ajustes (requieren conexión) ---

export const ajustes = {
  crearMedio: (nombre: string, ultimos4: string | null) =>
    api<MedioPago>('/medios-pago', { method: 'POST', body: { nombre, ultimos4 } }),
  editarMedio: (id: string, cambios: Partial<Pick<MedioPago, 'nombre' | 'ultimos4' | 'activo'>>) =>
    api<MedioPago>(`/medios-pago/${id}`, { method: 'PATCH', body: cambios }),
  ordenarMedios: (ids: string[]) => api<void>('/medios-pago/orden', { method: 'PUT', body: { ids } }),
  eliminarMedio: (id: string) => api<void>(`/medios-pago/${id}`, { method: 'DELETE' }),

  monedasComunes: () => api<MonedaComun[]>('/monedas/comunes'),
  crearMoneda: (codigo: string, nombre: string | null) =>
    api<Moneda>('/monedas', { method: 'POST', body: { codigo, nombre } }),
  editarMoneda: (codigo: string, cambios: Partial<Pick<Moneda, 'nombre' | 'activo'>>) =>
    api<Moneda>(`/monedas/${codigo}`, { method: 'PATCH', body: cambios }),
  monedaPorDefecto: (codigo: string) => api<Moneda>(`/monedas/${codigo}/por-defecto`, { method: 'POST' }),
  eliminarMoneda: (codigo: string) => api<void>(`/monedas/${codigo}`, { method: 'DELETE' }),
}

import { useSyncExternalStore } from 'react'
import { estadoSincronizacion, suscribir, type EstadoSincronizacion } from './sincronizacion'

export function useSincronizacion(): EstadoSincronizacion {
  return useSyncExternalStore(suscribir, estadoSincronizacion)
}

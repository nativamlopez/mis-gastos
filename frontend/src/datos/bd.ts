import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Gasto, GastoDatos } from '../api/tipos'

// Base local del teléfono (IndexedDB). Es lo que permite registrar y ver gastos sin señal.

/** Copia local de un gasto: lo que muestra la app, esté subido o no. */
export interface GastoLocal extends Gasto {
  /** Momento (ms) en que esta copia se confirmó contra el servidor; 0 si nunca. */
  vistoEn: number
}

/** Cambio pendiente de subir. Hay como mucho uno por gasto: el último estado gana. */
export interface Operacion {
  id: string // id del gasto
  tipo: 'guardar' | 'eliminar'
  datos?: GastoDatos // estado completo, para 'guardar'
  version: number // sube con cada cambio local; evita borrar un cambio más nuevo al confirmar
  creada: number // orden de subida (ms del primer cambio pendiente)
  error?: string // último rechazo del servidor (dato inválido): hay que corregir el gasto
  /** Ya se intentó enviar: el servidor pudo recibirlo aunque la respuesta no haya llegado. */
  intentado?: boolean
  /** Cambio de foto pendiente: subir la que está en el almacén `fotos`, o quitarla del servidor. */
  foto?: 'subir' | 'quitar'
}

/** Foto comprimida esperando subirse. Se borra del teléfono apenas llega al servidor. */
export interface FotoLocal {
  id: string // id del gasto
  datos: ArrayBuffer
  tipo: string
}

interface Esquema extends DBSchema {
  kv: { key: string; value: unknown }
  gastos: { key: string; value: GastoLocal; indexes: { fecha: string } }
  cola: { key: string; value: Operacion; indexes: { creada: number } }
  fotos: { key: string; value: FotoLocal }
}

export type BD = IDBPDatabase<Esquema>

let conexion: Promise<BD> | null = null

export function abrirBD(): Promise<BD> {
  conexion ??= openDB<Esquema>('mis-gastos', 2, {
    upgrade(bd, versionAnterior) {
      if (versionAnterior < 1) {
        bd.createObjectStore('kv')
        bd.createObjectStore('gastos', { keyPath: 'id' }).createIndex('fecha', 'fecha')
        bd.createObjectStore('cola', { keyPath: 'id' }).createIndex('creada', 'creada')
      }
      if (versionAnterior < 2) {
        // Etapa 4: fotos pendientes de subir (como ArrayBuffer: funciona en todos los navegadores).
        bd.createObjectStore('fotos', { keyPath: 'id' })
      }
    },
    blocking() {
      // Una versión más nueva de la app (otra pestaña) necesita actualizar la base: se suelta.
      void conexion?.then((bd) => bd.close())
      conexion = null
    },
  })
  return conexion
}

/** Solo para los tests: cierra la conexión para empezar con una base nueva. */
export async function cerrarBD(): Promise<void> {
  if (conexion) (await conexion).close()
  conexion = null
}

export async function leerKV<T>(clave: string): Promise<T | undefined> {
  return (await (await abrirBD()).get('kv', clave)) as T | undefined
}

export async function guardarKV(clave: string, valor: unknown): Promise<void> {
  await (await abrirBD()).put('kv', valor, clave)
}

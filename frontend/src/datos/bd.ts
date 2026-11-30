import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Gasto, MedioGuardado, MonedaGuardada } from './tipos'

// Base de datos del celular (IndexedDB). Aquí vive toda la información de la app:
// por eso es importante hacer copias de seguridad (Ajustes → Copia de seguridad).

/** Foto comprimida (JPEG ~300 KB) o su miniatura (160 px), guardadas como bytes. */
export interface Imagen {
  id: string // id del gasto
  datos: ArrayBuffer
  tipo: string
}

interface Esquema extends DBSchema {
  kv: { key: string; value: unknown }
  gastos: { key: string; value: Gasto; indexes: { fecha: string } }
  medios: { key: string; value: MedioGuardado }
  monedas: { key: string; value: MonedaGuardada }
  fotos: { key: string; value: Imagen }
  miniaturas: { key: string; value: Imagen }
}

export type BD = IDBPDatabase<Esquema>
export type Almacen = 'kv' | 'gastos' | 'medios' | 'monedas' | 'fotos' | 'miniaturas'

export const MEDIOS_INICIALES: MedioGuardado[] = [
  { id: 'efectivo', nombre: 'Efectivo', ultimos4: null, activo: true, orden: 1 },
  { id: 'qr-transferencia', nombre: 'QR / Transferencia', ultimos4: null, activo: true, orden: 2 },
  { id: 'wells-fargo', nombre: 'Wells Fargo', ultimos4: null, activo: true, orden: 3 },
  { id: 'banco-union', nombre: 'Banco Unión', ultimos4: null, activo: true, orden: 4 },
  { id: 'banco-bisa', nombre: 'Banco BISA', ultimos4: null, activo: true, orden: 5 },
]

export const MONEDAS_INICIALES: MonedaGuardada[] = [
  { codigo: 'BOB', nombre: 'Boliviano', simbolo: 'Bs', activo: true, por_defecto: true },
  { codigo: 'USD', nombre: 'Dólar estadounidense', simbolo: 'USD', activo: true, por_defecto: false },
  { codigo: 'PYG', nombre: 'Guaraní paraguayo', simbolo: 'PYG', activo: true, por_defecto: false },
  { codigo: 'ARS', nombre: 'Peso argentino', simbolo: 'ARS', activo: true, por_defecto: false },
]

const NOMBRE = 'mis-gastos-celular'
let conexion: Promise<BD> | null = null

export function abrirBD(): Promise<BD> {
  conexion ??= openDB<Esquema>(NOMBRE, 2, {
    async upgrade(bd, anterior, _nueva, tx) {
      if (anterior < 1) {
        bd.createObjectStore('kv')
        bd.createObjectStore('gastos', { keyPath: 'id' }).createIndex('fecha', 'fecha')
        bd.createObjectStore('medios', { keyPath: 'id' })
        bd.createObjectStore('monedas', { keyPath: 'codigo' })
        bd.createObjectStore('fotos', { keyPath: 'id' })
        bd.createObjectStore('miniaturas', { keyPath: 'id' })
      }
      // Datos iniciales (v2: + PYG, ARS, Wells Fargo, Banco Unión y Banco BISA).
      // En un celular que ya tenía la app solo se agrega lo que falta, al final de la lista.
      const medios = tx.objectStore('medios')
      const monedas = tx.objectStore('monedas')
      const existentes = await medios.getAll()
      const nombres = new Set(existentes.map((m) => m.nombre.toLowerCase()))
      let orden = Math.max(0, ...existentes.map((m) => m.orden))
      for (const medio of MEDIOS_INICIALES) {
        if (nombres.has(medio.nombre.toLowerCase()) || (await medios.get(medio.id))) continue
        await medios.put(existentes.length ? { ...medio, orden: ++orden } : medio)
      }
      for (const moneda of MONEDAS_INICIALES) {
        if (!(await monedas.get(moneda.codigo))) await monedas.put(moneda)
      }
    },
    blocking() {
      // Otra pestaña con una versión más nueva necesita actualizar la base: se suelta.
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

// ---------------- Avisos de cambios (para refrescar pantallas) ----------------

const oyentes = new Set<() => void>()
let revision = 0

export function suscribirCambios(oyente: () => void): () => void {
  oyentes.add(oyente)
  return () => oyentes.delete(oyente)
}

export function revisionActual(): number {
  return revision
}

/**
 * Se llama después de cada cambio en los datos: suma un cambio "sin copia de seguridad"
 * (para el recordatorio) y avisa a las pantallas.
 */
export async function registrarCambio(): Promise<void> {
  const bd = await abrirBD()
  const actuales = ((await bd.get('kv', 'cambiosSinCopia')) as number | undefined) ?? 0
  await bd.put('kv', actuales + 1, 'cambiosSinCopia')
  avisar()
}

export function avisar() {
  revision += 1
  oyentes.forEach((o) => o())
}

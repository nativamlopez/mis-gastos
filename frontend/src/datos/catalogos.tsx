import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { EnUso, ErrorApp, mensajeDeError } from '../lib/errores'
import { cantidadGastos } from '../lib/formato'
import { nuevoId } from '../lib/ids'
import { abrirBD, registrarCambio, suscribirCambios } from './bd'
import type { MedioGuardado, MedioPago, Moneda, MonedaComun, MonedaGuardada } from './tipos'

// Medios de pago y monedas (guardados en el celular). Los usan Registrar, Mis gastos y Ajustes.

interface Catalogos {
  medios: MedioPago[]
  monedas: Moneda[]
  estado: 'cargando' | 'listo' | 'error'
  error: string
  recargar: () => Promise<void>
}

const Contexto = createContext<Catalogos | null>(null)

export async function leerCatalogos(): Promise<{ medios: MedioPago[]; monedas: Moneda[] }> {
  const bd = await abrirBD()
  const [medios, monedas, gastos] = await Promise.all([bd.getAll('medios'), bd.getAll('monedas'), bd.getAll('gastos')])
  const porMedio = new Map<string, number>()
  const porMoneda = new Map<string, number>()
  for (const g of gastos) {
    if (g.medio_pago_id) porMedio.set(g.medio_pago_id, (porMedio.get(g.medio_pago_id) ?? 0) + 1)
    porMoneda.set(g.moneda_codigo, (porMoneda.get(g.moneda_codigo) ?? 0) + 1)
  }
  return {
    medios: medios
      .sort((a, b) => a.orden - b.orden)
      .map((m) => ({ ...m, num_gastos: porMedio.get(m.id) ?? 0 })),
    monedas: monedas
      .sort((a, b) => Number(b.por_defecto) - Number(a.por_defecto) || a.codigo.localeCompare(b.codigo))
      .map((m) => ({ ...m, num_gastos: porMoneda.get(m.codigo) ?? 0 })),
  }
}

export function CatalogosProvider({ children }: { children: ReactNode }) {
  const [medios, setMedios] = useState<MedioPago[]>([])
  const [monedas, setMonedas] = useState<Moneda[]>([])
  const [estado, setEstado] = useState<Catalogos['estado']>('cargando')
  const [error, setError] = useState('')

  const recargar = useCallback(async () => {
    try {
      const datos = await leerCatalogos()
      setMedios(datos.medios)
      setMonedas(datos.monedas)
      setEstado('listo')
      setError('')
    } catch (e) {
      setError(mensajeDeError(e))
      setEstado((anterior) => (anterior === 'listo' ? 'listo' : 'error'))
    }
  }, [])

  useEffect(() => {
    void recargar()
    // Cualquier cambio (un gasto nuevo, una restauración) actualiza las cantidades de gastos.
    return suscribirCambios(() => void recargar())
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

// ---------------- Operaciones de Ajustes ----------------

// Lista de "+ Agregar moneda". Para BOB se muestra "Bs"; para las demás, el código.
export const MONEDAS_COMUNES: MonedaComun[] = [
  { codigo: 'BOB', nombre: 'Boliviano', simbolo: 'Bs' },
  { codigo: 'USD', nombre: 'Dólar estadounidense', simbolo: 'USD' },
  { codigo: 'PYG', nombre: 'Guaraní paraguayo', simbolo: 'PYG' },
  { codigo: 'ARS', nombre: 'Peso argentino', simbolo: 'ARS' },
  { codigo: 'CLP', nombre: 'Peso chileno', simbolo: 'CLP' },
  { codigo: 'PEN', nombre: 'Sol peruano', simbolo: 'PEN' },
  { codigo: 'BRL', nombre: 'Real brasileño', simbolo: 'BRL' },
  { codigo: 'EUR', nombre: 'Euro', simbolo: 'EUR' },
]

const mensajeEnUso = (n: number) =>
  `Tiene ${cantidadGastos(n)}. No se puede eliminar: desactívala con el interruptor.`

async function contarGastos(condicion: (g: { medio_pago_id: string | null; moneda_codigo: string }) => boolean) {
  const gastos = await (await abrirBD()).getAll('gastos')
  return gastos.filter(condicion).length
}

async function medio(id: string): Promise<MedioGuardado> {
  const m = await (await abrirBD()).get('medios', id)
  if (!m) throw new ErrorApp('El medio de pago no existe.')
  return m
}

async function moneda(codigo: string): Promise<MonedaGuardada> {
  const m = await (await abrirBD()).get('monedas', codigo)
  if (!m) throw new ErrorApp(`La moneda ${codigo} no existe.`)
  return m
}

async function guardar<T>(almacen: 'medios' | 'monedas', valor: T) {
  await (await abrirBD()).put(almacen, valor as never)
  await registrarCambio()
}

export const ajustes = {
  async crearMedio(nombre: string, ultimos4: string | null) {
    const todos = await (await abrirBD()).getAll('medios')
    const orden = Math.max(0, ...todos.map((m) => m.orden)) + 1
    await guardar('medios', { id: nuevoId(), nombre, ultimos4, activo: true, orden } satisfies MedioGuardado)
  },

  async editarMedio(id: string, cambios: Partial<Pick<MedioGuardado, 'nombre' | 'ultimos4' | 'activo'>>) {
    await guardar('medios', { ...(await medio(id)), ...cambios })
  },

  async ordenarMedios(ids: string[]) {
    const bd = await abrirBD()
    const tx = bd.transaction('medios', 'readwrite')
    const todos = await tx.store.getAll()
    for (const m of todos) await tx.store.put({ ...m, orden: ids.indexOf(m.id) + 1 })
    await tx.done
    await registrarCambio()
  },

  async eliminarMedio(id: string) {
    const n = await contarGastos((g) => g.medio_pago_id === id)
    if (n > 0) throw new EnUso(mensajeEnUso(n))
    await (await abrirBD()).delete('medios', id)
    await registrarCambio()
  },

  async crearMoneda(codigo: string, nombre: string | null) {
    if (await (await abrirBD()).get('monedas', codigo)) {
      throw new ErrorApp(`La moneda ${codigo} ya existe. Si está desactivada, actívala con el interruptor.`)
    }
    const comun = MONEDAS_COMUNES.find((m) => m.codigo === codigo)
    await guardar('monedas', {
      codigo,
      nombre: nombre || comun?.nombre || codigo,
      simbolo: comun?.simbolo ?? codigo,
      activo: true,
      por_defecto: false,
    } satisfies MonedaGuardada)
  },

  async editarMoneda(codigo: string, cambios: Partial<Pick<MonedaGuardada, 'nombre' | 'activo'>>) {
    const actual = await moneda(codigo)
    if (cambios.activo === false && actual.por_defecto) {
      throw new ErrorApp('La moneda por defecto no se puede desactivar.')
    }
    await guardar('monedas', { ...actual, ...cambios })
  },

  /** La marca como moneda por defecto (y la activa). Solo puede haber una. */
  async monedaPorDefecto(codigo: string) {
    await moneda(codigo)
    const bd = await abrirBD()
    const tx = bd.transaction('monedas', 'readwrite')
    for (const m of await tx.store.getAll()) {
      const esta = m.codigo === codigo
      await tx.store.put({ ...m, por_defecto: esta, activo: esta ? true : m.activo })
    }
    await tx.done
    await registrarCambio()
  },

  async eliminarMoneda(codigo: string) {
    const actual = await moneda(codigo)
    if (actual.por_defecto) throw new EnUso('No se puede eliminar la moneda por defecto.')
    const n = await contarGastos((g) => g.moneda_codigo === codigo)
    if (n > 0) throw new EnUso(mensajeEnUso(n))
    await (await abrirBD()).delete('monedas', codigo)
    await registrarCambio()
  },
}

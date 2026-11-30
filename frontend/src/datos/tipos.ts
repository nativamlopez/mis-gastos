// Todo se guarda en el propio celular (IndexedDB). No hay servidor.

export interface MedioGuardado {
  id: string
  nombre: string
  ultimos4: string | null
  activo: boolean
  orden: number
}

export interface MonedaGuardada {
  codigo: string
  nombre: string
  simbolo: string // "Bs" para BOB; el código para las demás
  activo: boolean
  por_defecto: boolean
}

/** Como se muestran en Ajustes y en los filtros: con la cantidad de gastos que los usan. */
export interface MedioPago extends MedioGuardado {
  num_gastos: number
}

export interface Moneda extends MonedaGuardada {
  num_gastos: number
}

export interface MonedaComun {
  codigo: string
  nombre: string
  simbolo: string
}

export interface Gasto {
  id: string
  fecha: string // YYYY-MM-DD
  monto: string // "1234.50"
  moneda_codigo: string
  medio_pago_id: string | null // null = "Otro"
  es_oficina: boolean
  nota: string
  tiene_foto: boolean
  creado_en: string
  actualizado_en: string
}

/** Lo que entrega el formulario al guardar. */
export interface GastoDatos {
  fecha: string
  monto: string
  moneda_codigo: string
  medio_pago_id: string | null
  es_oficina: boolean
  nota: string
}

export type TipoGasto = 'todos' | 'oficina' | 'personal'

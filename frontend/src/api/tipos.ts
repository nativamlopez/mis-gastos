export interface MedioPago {
  id: string
  nombre: string
  ultimos4: string | null
  activo: boolean
  orden: number
  num_gastos: number
}

export interface Moneda {
  codigo: string
  nombre: string
  simbolo: string
  activo: boolean
  por_defecto: boolean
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

/** Lo que se envía en PUT /gastos/{id}. */
export interface GastoDatos {
  fecha: string
  monto: string
  moneda_codigo: string
  medio_pago_id: string | null
  es_oficina: boolean
  nota: string
  creado_en?: string
}

export type TipoGasto = 'todos' | 'oficina' | 'personal'

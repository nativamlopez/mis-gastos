import { ChevronDown } from 'lucide-react'
import type { ReactNode, SelectHTMLAttributes } from 'react'

export function Interruptor({
  activo,
  etiqueta,
  disabled,
  onCambiar,
}: {
  activo: boolean
  etiqueta: string
  disabled?: boolean
  onCambiar: (valor: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      className="interruptor"
      aria-checked={activo}
      aria-label={etiqueta}
      disabled={disabled}
      onClick={() => onCambiar(!activo)}
    >
      <span />
    </button>
  )
}

export function Segmentado<T extends string>({
  opciones,
  valor,
  etiqueta,
  onCambiar,
}: {
  opciones: { valor: T; texto: string }[]
  valor: T
  etiqueta: string
  onCambiar: (valor: T) => void
}) {
  return (
    <div className="segmentado" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === valor}
          onClick={() => onCambiar(o.valor)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  )
}

export function Selector({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  return (
    <div className="selector">
      <select {...props}>{children}</select>
      <ChevronDown size={20} aria-hidden />
    </div>
  )
}

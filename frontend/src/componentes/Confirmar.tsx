import { useEffect, useRef, type ReactNode } from 'react'

/** Hoja que sube desde abajo (diálogo modal). Se cierra con "atrás"/Esc o tocando fuera. */
export function Hoja({
  titulo,
  texto,
  onCerrar,
  acciones,
  children,
}: {
  titulo: string
  texto?: ReactNode
  onCerrar: () => void
  /** Botones: el último queda arriba (el principal, al alcance del pulgar). */
  acciones: ReactNode
  children?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialogo = ref.current
    if (dialogo && !dialogo.open) dialogo.showModal()
    return () => dialogo?.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className="hoja"
      aria-labelledby="hoja-titulo"
      onCancel={(e) => {
        e.preventDefault()
        onCerrar()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onCerrar() // toque fuera de la hoja
      }}
    >
      <h2 id="hoja-titulo">{titulo}</h2>
      {texto && <p>{texto}</p>}
      {children}
      <div className="botones-fila">{acciones}</div>
    </dialog>
  )
}

interface Props {
  titulo: string
  texto?: string
  confirmar: string
  /** Rojo para acciones que no se pueden deshacer (por defecto); teal para las demás. */
  peligro?: boolean
  ocupado?: boolean
  onConfirmar: () => void
  onCancelar: () => void
}

export function Confirmar({ titulo, texto, confirmar, peligro = true, ocupado, onConfirmar, onCancelar }: Props) {
  return (
    <Hoja
      titulo={titulo}
      texto={texto}
      onCerrar={onCancelar}
      acciones={
        <>
          <button type="button" className="boton-secundario" onClick={onCancelar} autoFocus>
            Cancelar
          </button>
          <button
            type="button"
            className={peligro ? 'boton-peligro lleno' : 'boton-principal'}
            onClick={onConfirmar}
            disabled={ocupado}
          >
            {confirmar}
          </button>
        </>
      }
    />
  )
}

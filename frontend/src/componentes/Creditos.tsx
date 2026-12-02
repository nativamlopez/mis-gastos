import { Info } from 'lucide-react'
import { useState } from 'react'
import logoBuckdi from '../assets/logo-buckdi.png'
import { Hoja } from './Confirmar'

const SITIO = 'https://buck-di.com/'

/** Botón de información con los créditos de la app. */
export function BotonCreditos() {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button
        type="button"
        className="boton-icono con-borde"
        aria-label="Información y créditos"
        onClick={() => setAbierto(true)}
      >
        <Info size={22} />
      </button>
      {abierto && (
        <Hoja
          titulo="Mis gastos"
          texto="Registro de gastos con foto del comprobante. Todo se guarda solo en este celular."
          onCerrar={() => setAbierto(false)}
          acciones={
            <button type="button" className="boton-secundario" autoFocus onClick={() => setAbierto(false)}>
              Cerrar
            </button>
          }
        >
          <a className="creditos" href={SITIO} target="_blank" rel="noopener noreferrer">
            <span>Desarrollado por</span>
            <img src={logoBuckdi} alt="Buckdi" width={200} height={97} />
            <span className="creditos-sitio">buck-di.com</span>
          </a>
        </Hoja>
      )}
    </>
  )
}

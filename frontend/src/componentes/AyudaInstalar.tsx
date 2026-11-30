import { Share, SquarePlus, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Hoja } from './Confirmar'

// Ayuda que se muestra una sola vez en iPhone/iPad con Safari, si la app no está instalada.
// En iPhone, la app instalada y la pestaña de Safari guardan los datos por separado:
// por eso conviene instalarla y usar siempre el ícono.

const CLAVE = 'mis-gastos:ayuda-instalar-vista'

function esSafariDeIOS(): boolean {
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  const otroNavegador = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)
  return ios && !otroNavegador && /Safari/.test(ua)
}

function estaInstalada(): boolean {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone
  return standalone === true || window.matchMedia('(display-mode: standalone)').matches
}

function yaSeVio(): boolean {
  try {
    return localStorage.getItem(CLAVE) === '1'
  } catch {
    return false
  }
}

export function AyudaInstalar() {
  const [visible, setVisible] = useState(() => esSafariDeIOS() && !estaInstalada() && !yaSeVio())
  if (!visible) return null

  function cerrar() {
    try {
      localStorage.setItem(CLAVE, '1')
    } catch {
      // sin almacenamiento: se volverá a mostrar, no es grave
    }
    setVisible(false)
  }

  return (
    <Hoja
      titulo="Instala Mis gastos en tu iPhone"
      onCerrar={cerrar}
      acciones={
        <button type="button" className="boton-principal" onClick={cerrar} autoFocus>
          Entendido
        </button>
      }
    >
      <ol className="pasos-instalar">
        <li>
          <Share size={22} aria-hidden />
          <span>
            Toca <strong>Compartir</strong> en la barra de Safari.
          </span>
        </li>
        <li>
          <SquarePlus size={22} aria-hidden />
          <span>
            Elige <strong>Agregar a inicio</strong>.
          </span>
        </li>
        <li>
          <Smartphone size={22} aria-hidden />
          <span>
            Desde ahora abre la app con su ícono: funciona sin señal y tus gastos se guardan ahí.
            Lo que registres en Safari no aparece en la app instalada.
          </span>
        </li>
      </ol>
    </Hoja>
  )
}

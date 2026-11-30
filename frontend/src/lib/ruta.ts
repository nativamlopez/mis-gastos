import { useEffect, useState } from 'react'

// Navegación mínima por hash: #/ (Registrar), #/gastos, #/gastos/<id>, #/ajustes.
// Así funciona el botón "atrás" de Android y no hace falta configurar nada en nginx.

export type Ruta =
  | { pantalla: 'registrar' }
  | { pantalla: 'gastos' }
  | { pantalla: 'editar'; id: string }
  | { pantalla: 'ajustes' }

function leerRuta(): Ruta {
  const partes = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (partes[0] === 'gastos' && partes[1]) return { pantalla: 'editar', id: partes[1] }
  if (partes[0] === 'gastos') return { pantalla: 'gastos' }
  if (partes[0] === 'ajustes') return { pantalla: 'ajustes' }
  return { pantalla: 'registrar' }
}

const EVENTO = 'cambio-de-ruta'

export function useRuta(): Ruta {
  const [ruta, setRuta] = useState(leerRuta)
  useEffect(() => {
    const actualizar = () => setRuta(leerRuta())
    window.addEventListener('popstate', actualizar)
    window.addEventListener(EVENTO, actualizar)
    return () => {
      window.removeEventListener('popstate', actualizar)
      window.removeEventListener(EVENTO, actualizar)
    }
  }, [])
  return ruta
}

export function ir(hash: string, { reemplazar = false } = {}) {
  if (location.hash === hash) return
  if (reemplazar) history.replaceState(history.state, '', hash)
  else history.pushState({ interna: true }, '', hash)
  window.dispatchEvent(new Event(EVENTO))
  window.scrollTo(0, 0)
}

/** Vuelve a la pantalla anterior si se llegó desde la app; si no, va a `respaldo`. */
export function volver(respaldo: string) {
  if (history.state?.interna) history.back()
  else ir(respaldo, { reemplazar: true })
}

import { registerSW } from 'virtual:pwa-register'

// Registra el service worker que guarda la app en el teléfono (abre sin señal).
//
// Cuando hay una versión nueva, no se recarga en medio de un registro:
// - si la app recién se abrió (menos de 10 s), se actualiza enseguida;
// - si no, se actualiza la próxima vez que la app pase a segundo plano.

const abiertaEn = Date.now()

export function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return

  const actualizar = registerSW({
    onNeedRefresh() {
      if (Date.now() - abiertaEn < 10_000) {
        void actualizar(true)
        return
      }
      const alOcultar = () => {
        if (document.visibilityState !== 'hidden') return
        document.removeEventListener('visibilitychange', alOcultar)
        void actualizar(true)
      }
      document.addEventListener('visibilitychange', alOcultar)
    },
  })
}

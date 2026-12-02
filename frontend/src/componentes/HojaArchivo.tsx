import { Download, Share2 } from 'lucide-react'
import { compartir, descargar, puedeCompartir, tamanoLegible } from '../datos/archivos'
import { Hoja } from './Confirmar'
import { useToast } from './Toast'

interface Props {
  titulo: string
  texto: string
  archivo: File
  /** Versión que sí se puede compartir donde el navegador no acepta ZIP (la planilla CSV). */
  planilla?: File
  /** Se llama cuando el archivo completo se compartió o se descargó. */
  onEntregado?: () => void
  onCerrar: () => void
}

/** Archivo listo: botones para compartirlo o descargarlo, según lo que permita el navegador. */
export function HojaArchivo({ titulo, texto, archivo, planilla, onEntregado, onCerrar }: Props) {
  const toast = useToast()
  const aceptaZip = puedeCompartir(archivo)
  const planillaCompartible = !aceptaZip && planilla && puedeCompartir(planilla) ? planilla : null

  async function alCompartir(elegido: File) {
    const resultado = await compartir(elegido)
    if (resultado === 'cancelado') return // la hoja sigue abierta para elegir otra opción
    if (resultado === 'fallo') {
      onCerrar()
      toast('No se pudo compartir. Vuelve a intentar y usa Descargar.', 'error')
      return
    }
    if (elegido === archivo) onEntregado?.()
    onCerrar()
  }

  function alDescargar() {
    descargar(archivo)
    onEntregado?.()
    onCerrar()
    toast(`Descargado: ${archivo.name}`)
  }

  return (
    <Hoja
      titulo={titulo}
      texto={`${archivo.name} · ${tamanoLegible(archivo.size)}. ${texto}`}
      onCerrar={onCerrar}
      acciones={
        <>
          {planillaCompartible && (
            <button type="button" className="boton-secundario" onClick={() => void alCompartir(planillaCompartible)}>
              <Share2 size={20} aria-hidden />
              Compartir planilla (CSV, sin fotos)
            </button>
          )}
          <button type="button" className={aceptaZip ? 'boton-secundario' : 'boton-principal'} onClick={alDescargar}>
            <Download size={20} aria-hidden />
            Descargar
          </button>
          {aceptaZip && (
            <button type="button" className="boton-principal" autoFocus onClick={() => void alCompartir(archivo)}>
              <Share2 size={20} aria-hidden />
              Compartir
            </button>
          )}
        </>
      }
    >
      {!aceptaZip && (
        <p className="ayuda">
          Este navegador no deja compartir archivos ZIP. Descárgalo y envíalo desde WhatsApp o el correo, como
          documento adjunto (queda en Descargas).
        </p>
      )}
    </Hoja>
  )
}

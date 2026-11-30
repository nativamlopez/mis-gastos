import { CloudUpload, Download, LoaderCircle, Share2, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { descargar, entregar, tamanoLegible } from '../datos/archivos'
import { crearRespaldo, marcarCopiaHecha, useEstadoCopia, type EstadoCopia } from '../datos/respaldo'
import { mensajeDeError } from '../lib/errores'
import { Hoja } from './Confirmar'
import { useToast } from './Toast'

/** Arma la copia y la comparte (celular) o la descarga. Marca la copia como hecha. */
export function useHacerCopia(): { hacer: () => Promise<void>; ocupado: boolean; hoja: ReactNode } {
  const toast = useToast()
  const [ocupado, setOcupado] = useState(false)
  const [listo, setListo] = useState<File | null>(null)

  async function terminar(entregado: boolean) {
    if (!entregado) return
    await marcarCopiaHecha()
    toast('Copia de seguridad lista')
  }

  async function hacer() {
    setOcupado(true)
    try {
      const archivo = await crearRespaldo()
      const resultado = await entregar(archivo)
      if (resultado === 'necesita-toque') setListo(archivo)
      else await terminar(resultado !== 'cancelado')
    } catch (e) {
      toast(mensajeDeError(e), 'error')
    } finally {
      setOcupado(false)
    }
  }

  const hoja = listo && (
    <Hoja
      titulo="La copia está lista"
      texto={`${listo.name} · ${tamanoLegible(listo.size)}. Guárdala fuera del celular: Drive, correo o WhatsApp.`}
      onCerrar={() => setListo(null)}
      acciones={
        <>
          <button
            type="button"
            className="boton-secundario"
            onClick={() => {
              descargar(listo)
              setListo(null)
              void terminar(true)
            }}
          >
            <Download size={20} aria-hidden />
            Descargar
          </button>
          <button
            type="button"
            className="boton-principal"
            autoFocus
            onClick={() => {
              const archivo = listo
              setListo(null)
              void entregar(archivo).then((r) => terminar(r === 'compartido' || r === 'descargado'))
            }}
          >
            <Share2 size={20} aria-hidden />
            Guardar o compartir
          </button>
        </>
      }
    />
  )

  return { hacer, ocupado, hoja }
}

export function haceCuanto(iso: string): string {
  const minutos = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (minutos < 1) return 'hace un momento'
  if (minutos < 60) return minutos === 1 ? 'hace 1 minuto' : `hace ${minutos} minutos`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return horas === 1 ? 'hace 1 hora' : `hace ${horas} horas`
  const dias = Math.floor(horas / 24)
  return dias === 1 ? 'ayer' : `hace ${dias} días`
}

/** Hay que recordar la copia: cambios sin respaldar y nunca se hizo, o pasó más de un día. */
export function copiaAtrasada(estado: EstadoCopia): boolean {
  if (estado.cambios === 0) return false
  if (!estado.ultima) return true
  return Date.now() - new Date(estado.ultima).getTime() >= 24 * 3600 * 1000
}

export function textoEstadoCopia(estado: EstadoCopia): string {
  const cambios =
    estado.cambios === 0 ? 'sin cambios desde entonces' : estado.cambios === 1 ? '1 cambio sin respaldar' : `${estado.cambios} cambios sin respaldar`
  return estado.ultima ? `Última copia ${haceCuanto(estado.ultima)} · ${cambios}` : 'Todavía no hiciste ninguna copia'
}

/** Nota al inicio (Registrar): recuerda hacer la copia de seguridad seguido. */
export function RecordatorioCopia() {
  const estado = useEstadoCopia()
  const { hacer, ocupado, hoja } = useHacerCopia()
  if (!estado) return null
  const atrasada = copiaAtrasada(estado)

  const boton = (
    <button type="button" className="enlace" onClick={() => void hacer()} disabled={ocupado}>
      {ocupado ? <LoaderCircle size={18} className="girando" aria-hidden /> : <CloudUpload size={18} aria-hidden />}
      {ocupado ? 'Preparando…' : 'Hacer copia'}
    </button>
  )

  return (
    <>
      <section className={`recordatorio-copia ${atrasada ? 'atrasada' : ''}`} aria-label="Copia de seguridad">
        {atrasada ? <ShieldAlert size={22} aria-hidden /> : <ShieldCheck size={22} aria-hidden />}
        <div className="recordatorio-texto">
          <strong>{atrasada ? 'Haz una copia de seguridad' : 'Tus gastos están solo en este celular'}</strong>
          <span>
            {atrasada && !estado.ultima
              ? 'Si pierdes o cambias el celular, se pierden. Haz copias seguido.'
              : textoEstadoCopia(estado)}
          </span>
          {boton}
        </div>
      </section>
      {hoja}
    </>
  )
}

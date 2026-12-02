import { FileSpreadsheet, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { HojaArchivo } from '../componentes/HojaArchivo'
import { useToast } from '../componentes/Toast'
import { prepararExport, type Exportacion } from '../datos/exportar'
import type { FiltroGastos } from '../datos/gastos'
import { mensajeDeError } from '../lib/errores'

/** Botón "Excel" de Mis gastos: arma en el celular el ZIP (Excel + fotos) con los filtros activos. */
export function BotonExcel({ filtro, hayGastos }: { filtro: FiltroGastos; hayGastos: boolean }) {
  const toast = useToast()
  const [preparando, setPreparando] = useState(false)
  const [listo, setListo] = useState<Exportacion | null>(null)

  async function exportar() {
    if (!hayGastos) {
      toast('No hay gastos para exportar en este período.', 'error')
      return
    }
    setPreparando(true)
    try {
      setListo(await prepararExport(filtro))
    } catch (e) {
      toast(mensajeDeError(e), 'error')
    } finally {
      setPreparando(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="boton-texto-icono"
        onClick={() => void exportar()}
        disabled={preparando}
        aria-busy={preparando}
      >
        {preparando ? <LoaderCircle size={20} className="girando" aria-hidden /> : <FileSpreadsheet size={20} aria-hidden />}
        {preparando ? 'Preparando…' : 'Excel'}
      </button>
      {listo && (
        <HojaArchivo
          titulo="El Excel está listo"
          texto="Incluye la carpeta de fotos."
          archivo={listo.zip}
          planilla={listo.csv}
          onCerrar={() => setListo(null)}
        />
      )}
    </>
  )
}

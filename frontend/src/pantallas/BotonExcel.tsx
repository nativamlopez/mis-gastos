import { Download, FileSpreadsheet, LoaderCircle, Share2 } from 'lucide-react'
import { useState } from 'react'
import { Hoja } from '../componentes/Confirmar'
import { useToast } from '../componentes/Toast'
import { descargar, entregar, tamanoLegible } from '../datos/archivos'
import { prepararExport } from '../datos/exportar'
import type { FiltroGastos } from '../datos/gastos'
import { mensajeDeError } from '../lib/errores'

/** Botón "Excel" de Mis gastos: arma en el celular el ZIP (Excel + fotos) con los filtros activos. */
export function BotonExcel({ filtro, hayGastos }: { filtro: FiltroGastos; hayGastos: boolean }) {
  const toast = useToast()
  const [preparando, setPreparando] = useState(false)
  const [listo, setListo] = useState<File | null>(null) // para compartir con un toque nuevo

  async function exportar() {
    if (!hayGastos) {
      toast('No hay gastos para exportar en este período.', 'error')
      return
    }
    setPreparando(true)
    try {
      const archivo = await prepararExport(filtro)
      const resultado = await entregar(archivo)
      if (resultado === 'necesita-toque') setListo(archivo)
      if (resultado === 'descargado') toast(`Descargado: ${archivo.name}`)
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
        <Hoja
          titulo="El Excel está listo"
          texto={`${listo.name} · ${tamanoLegible(listo.size)}. Incluye la carpeta de fotos.`}
          onCerrar={() => setListo(null)}
          acciones={
            <>
              <button
                type="button"
                className="boton-secundario"
                onClick={() => {
                  descargar(listo)
                  setListo(null)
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
                  void entregar(archivo)
                }}
              >
                <Share2 size={20} aria-hidden />
                Compartir
              </button>
            </>
          }
        />
      )}
    </>
  )
}

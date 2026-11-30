import { Download, FileSpreadsheet, LoaderCircle, Share2 } from 'lucide-react'
import { useState } from 'react'
import { mensajeDeError } from '../api/cliente'
import { Confirmar, Hoja } from '../componentes/Confirmar'
import { useToast } from '../componentes/Toast'
import { descargar, entregar, prepararExport, tamanoLegible } from '../datos/exportar'
import type { FiltroGastos } from '../datos/gastos'
import { estadoSincronizacion, sincronizar } from '../datos/sincronizacion'

/** Botón "Excel" de Mis gastos: exporta el ZIP (Excel + fotos) con los filtros activos. */
export function BotonExcel({ filtro, hayGastos }: { filtro: FiltroGastos; hayGastos: boolean }) {
  const toast = useToast()
  const [preparando, setPreparando] = useState(false)
  const [pendientes, setPendientes] = useState(0) // > 0: preguntar si exportar igual
  const [listo, setListo] = useState<File | null>(null) // para compartir con un toque nuevo

  async function alTocar() {
    if (!hayGastos) {
      toast('No hay gastos para exportar en este período.', 'error')
      return
    }
    setPreparando(true)
    // Lo pendiente del teléfono se sube antes, para que entre en el Excel.
    if (estadoSincronizacion().pendientes > 0) await sincronizar()
    const quedan = estadoSincronizacion().pendientes
    if (quedan > 0) {
      setPreparando(false)
      setPendientes(quedan)
      return
    }
    await exportar()
  }

  async function exportar() {
    setPendientes(0)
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
        onClick={() => void alTocar()}
        disabled={preparando}
        aria-busy={preparando}
      >
        {preparando ? <LoaderCircle size={20} className="girando" aria-hidden /> : <FileSpreadsheet size={20} aria-hidden />}
        {preparando ? 'Preparando…' : 'Excel'}
      </button>

      {pendientes > 0 && (
        <Confirmar
          titulo={pendientes === 1 ? 'Hay 1 gasto sin subir' : `Hay ${pendientes} gastos sin subir`}
          texto="Sin conexión no se pueden subir ahora, así que el Excel no los va a incluir."
          confirmar="Exportar igual"
          peligro={false}
          onConfirmar={() => void exportar()}
          onCancelar={() => setPendientes(0)}
        />
      )}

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

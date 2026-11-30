import { ArrowLeft, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ErrorApi, mensajeDeError } from '../api/cliente'
import { Confirmar } from '../componentes/Confirmar'
import { useToast } from '../componentes/Toast'
import { useCatalogos } from '../datos/catalogos'
import { eliminarGasto, guardarGasto, obtenerGasto, type GastoVista } from '../datos/gastos'
import { volver } from '../lib/ruta'
import { FormularioGasto } from './FormularioGasto'

export function EditarGasto({ id }: { id: string }) {
  const toast = useToast()
  const catalogos = useCatalogos()
  const [gasto, setGasto] = useState<GastoVista | null>(null)
  const [error, setError] = useState('')
  const [confirmando, setConfirmando] = useState(false)

  useEffect(() => {
    const control = new AbortController()
    obtenerGasto(id, control.signal)
      .then(setGasto)
      .catch((e) => {
        if (control.signal.aborted) return
        setError(e instanceof ErrorApi && e.status === 404 ? 'Este gasto ya no existe.' : mensajeDeError(e))
      })
    return () => control.abort()
  }, [id])

  async function eliminar() {
    setConfirmando(false)
    await eliminarGasto(id)
    toast('Gasto eliminado')
    volver('#/gastos')
  }

  return (
    <main className="pantalla">
      <header className="encabezado">
        <button type="button" className="boton-icono" aria-label="Volver" onClick={() => volver('#/gastos')}>
          <ArrowLeft size={24} />
        </button>
        <h1>Editar gasto</h1>
      </header>

      {error && <p className="centrado">{error}</p>}
      {!error && (!gasto || catalogos.estado !== 'listo') && <p className="centrado">Cargando…</p>}
      {gasto?.error && (
        <p className="aviso error" role="alert">
          <TriangleAlert size={18} aria-hidden />
          No se pudo subir: {gasto.error} Corrígelo y guárdalo de nuevo.
        </p>
      )}
      {!error && gasto && catalogos.estado === 'listo' && (
        <FormularioGasto
          inicial={gasto}
          textoBoton="Guardar cambios"
          enviar={async (datos, cambioFoto) => {
            await guardarGasto(id, datos, cambioFoto)
            toast('Cambios guardados')
            volver('#/gastos')
          }}
          pie={
            <button type="button" className="boton-peligro" onClick={() => setConfirmando(true)}>
              <Trash2 size={20} aria-hidden />
              Eliminar gasto
            </button>
          }
        />
      )}

      {confirmando && (
        <Confirmar
          titulo="¿Eliminar este gasto?"
          texto="No se puede deshacer."
          confirmar="Eliminar gasto"
          onConfirmar={() => void eliminar()}
          onCancelar={() => setConfirmando(false)}
        />
      )}
    </main>
  )
}

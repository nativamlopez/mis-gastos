import { useState } from 'react'
import { RecordatorioCopia } from '../componentes/CopiaSeguridad'
import { BotonCreditos } from '../componentes/Creditos'
import { useToast } from '../componentes/Toast'
import { useCatalogos } from '../datos/catalogos'
import { guardarGasto } from '../datos/gastos'
import { nuevoId } from '../lib/ids'
import { FormularioGasto } from './FormularioGasto'

export function Registrar() {
  const toast = useToast()
  const { estado, error, recargar } = useCatalogos()
  const [id, setId] = useState(nuevoId)

  return (
    <main className="pantalla">
      <header className="encabezado">
        <h1>Nuevo gasto</h1>
        <BotonCreditos />
      </header>

      <RecordatorioCopia />

      {estado === 'cargando' && <p className="centrado">Cargando…</p>}
      {estado === 'error' && (
        <div className="centrado">
          <p>{error}</p>
          <button type="button" className="boton-secundario" onClick={() => void recargar()}>
            Reintentar
          </button>
        </div>
      )}
      {estado === 'listo' && (
        <FormularioGasto
          key={id} // al cambiar el id, el formulario se limpia (mantiene moneda y medio usados)
          textoBoton="Guardar gasto"
          enviar={async (datos, cambioFoto) => {
            await guardarGasto(id, datos, cambioFoto)
            toast('Gasto guardado')
            setId(nuevoId())
            window.scrollTo(0, 0)
          }}
        />
      )}
    </main>
  )
}

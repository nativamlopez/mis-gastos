import { useState } from 'react'
import { ChipPendientes } from '../componentes/ChipPendientes'
import { useToast } from '../componentes/Toast'
import { useCatalogos } from '../datos/catalogos'
import { guardarGasto } from '../datos/gastos'
import { nuevoId } from '../lib/ids'
import { FormularioGasto } from './FormularioGasto'

export function Registrar() {
  const toast = useToast()
  const { estado, error, recargar } = useCatalogos()
  // El id lo genera el teléfono: si el envío se repite, el servidor no duplica el gasto.
  const [id, setId] = useState(nuevoId)

  return (
    <main className="pantalla">
      <header className="encabezado">
        <h1>Nuevo gasto</h1>
        <ChipPendientes />
      </header>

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
            // Se guarda en el teléfono al instante (con la foto); la subida sigue sola en segundo plano.
            await guardarGasto(id, { ...datos, creado_en: new Date().toISOString() }, cambioFoto)
            toast('Gasto guardado')
            setId(nuevoId())
            window.scrollTo(0, 0)
          }}
        />
      )}
    </main>
  )
}

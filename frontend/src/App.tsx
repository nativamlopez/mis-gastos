import { useState } from 'react'
import { AyudaInstalar } from './componentes/AyudaInstalar'
import { BarraInferior } from './componentes/BarraInferior'
import { ToastProvider } from './componentes/Toast'
import { CatalogosProvider } from './datos/catalogos'
import { useRuta } from './lib/ruta'
import { Ajustes } from './pantallas/Ajustes'
import { EditarGasto } from './pantallas/EditarGasto'
import { filtroInicial, type FiltroPantalla } from './pantallas/filtro'
import { MisGastos } from './pantallas/MisGastos'
import { Registrar } from './pantallas/Registrar'

// Todo funciona en el celular, sin servidor y sin conexión: no hay login.

export default function App() {
  return (
    <ToastProvider>
      <CatalogosProvider>
        <Principal />
      </CatalogosProvider>
    </ToastProvider>
  )
}

function Principal() {
  const ruta = useRuta()
  // El filtro vive aquí para que no se pierda al ir a editar un gasto o a Ajustes y volver.
  const [filtro, setFiltro] = useState<FiltroPantalla>(filtroInicial)

  return (
    <div className="app">
      {ruta.pantalla === 'registrar' && <Registrar />}
      {ruta.pantalla === 'gastos' && <MisGastos filtro={filtro} onFiltro={setFiltro} />}
      {ruta.pantalla === 'editar' && <EditarGasto key={ruta.id} id={ruta.id} />}
      {ruta.pantalla === 'ajustes' && <Ajustes />}
      <BarraInferior activa={ruta.pantalla === 'registrar' ? 'registrar' : 'gastos'} />
      <AyudaInstalar />
    </div>
  )
}

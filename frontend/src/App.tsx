import { useCallback, useEffect, useState } from 'react'
import { alPerderLaSesion, api, ErrorApi } from './api/cliente'
import { AyudaInstalar } from './componentes/AyudaInstalar'
import { BarraInferior } from './componentes/BarraInferior'
import { ToastProvider } from './componentes/Toast'
import { CatalogosProvider } from './datos/catalogos'
import { iniciarSincronizacion } from './datos/sincronizacion'
import { filtroInicial, type FiltroPantalla } from './pantallas/filtro'
import { Ajustes } from './pantallas/Ajustes'
import { EditarGasto } from './pantallas/EditarGasto'
import { Login } from './pantallas/Login'
import { MisGastos } from './pantallas/MisGastos'
import { Registrar } from './pantallas/Registrar'
import { useRuta } from './lib/ruta'

type EstadoSesion = 'verificando' | 'fuera' | 'dentro'

// Recuerda en el teléfono que ya se inició sesión, para poder entrar sin señal.
const CLAVE_SESION = 'mis-gastos:sesion'

function recordarSesion(activa: boolean) {
  try {
    if (activa) localStorage.setItem(CLAVE_SESION, '1')
    else localStorage.removeItem(CLAVE_SESION)
  } catch {
    // sin almacenamiento: solo se pierde el acceso sin señal
  }
}

function habiaSesion(): boolean {
  try {
    return localStorage.getItem(CLAVE_SESION) === '1'
  } catch {
    return false
  }
}

export default function App() {
  const [sesion, setSesion] = useState<EstadoSesion>('verificando')

  const entrar = useCallback(() => {
    recordarSesion(true)
    setSesion('dentro')
  }, [])

  const verificar = useCallback(async () => {
    try {
      await api('/auth/yo')
      entrar()
    } catch (e) {
      // Sin señal no se puede verificar: se entra si ya se había iniciado sesión antes.
      if (e instanceof ErrorApi && e.transitorio && habiaSesion()) setSesion('dentro')
      else setSesion('fuera')
    }
  }, [entrar])

  useEffect(() => {
    alPerderLaSesion(() => {
      recordarSesion(false)
      setSesion('fuera')
    })
    void verificar()
  }, [verificar])

  if (sesion === 'verificando') return <div className="centrado">Cargando…</div>
  if (sesion === 'fuera') return <Login onEntrar={entrar} />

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

  // Sube lo pendiente al abrir, al volver la señal, al volver a la app y cada 60 s.
  useEffect(() => iniciarSincronizacion(), [])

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

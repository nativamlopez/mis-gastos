import { CircleAlert, CircleCheck } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

type Tipo = 'ok' | 'error'
type Mostrar = (mensaje: string, tipo?: Tipo) => void

const Contexto = createContext<Mostrar>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ mensaje: string; tipo: Tipo; clave: number } | null>(null)
  const temporizador = useRef<number | undefined>(undefined)

  const mostrar = useCallback<Mostrar>((mensaje, tipo = 'ok') => {
    window.clearTimeout(temporizador.current)
    setToast({ mensaje, tipo, clave: Date.now() })
    temporizador.current = window.setTimeout(() => setToast(null), tipo === 'error' ? 4000 : 2500)
  }, [])

  useEffect(() => () => window.clearTimeout(temporizador.current), [])

  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <div aria-live="polite" role="status">
        {toast && (
          <div key={toast.clave} className={`toast ${toast.tipo === 'error' ? 'error' : ''}`}>
            {toast.tipo === 'error' ? <CircleAlert size={20} /> : <CircleCheck size={20} />}
            {toast.mensaje}
          </div>
        )}
      </div>
    </Contexto.Provider>
  )
}

export function useToast(): Mostrar {
  return useContext(Contexto)
}

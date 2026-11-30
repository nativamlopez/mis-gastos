import { CirclePlus, ListChecks } from 'lucide-react'
import type { MouseEvent } from 'react'
import { ir } from '../lib/ruta'

export function BarraInferior({ activa }: { activa: 'registrar' | 'gastos' }) {
  const navegar = (hash: string) => (e: MouseEvent) => {
    e.preventDefault()
    ir(hash)
  }
  return (
    <div className="barra-inferior">
      <nav aria-label="Secciones">
        <a
          href="#/"
          className="pestana"
          aria-current={activa === 'registrar' ? 'page' : undefined}
          onClick={navegar('#/')}
        >
          <span className="icono-pestana">
            <CirclePlus size={24} aria-hidden />
          </span>
          Registrar
        </a>
        <a
          href="#/gastos"
          className="pestana"
          aria-current={activa === 'gastos' ? 'page' : undefined}
          onClick={navegar('#/gastos')}
        >
          <span className="icono-pestana">
            <ListChecks size={24} aria-hidden />
          </span>
          Mis gastos
        </a>
      </nav>
    </div>
  )
}

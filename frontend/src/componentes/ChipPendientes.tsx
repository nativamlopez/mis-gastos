import { CloudUpload } from 'lucide-react'
import { useSincronizacion } from '../datos/useSincronizacion'

/** "N por subir": cambios guardados en el teléfono que todavía no llegaron al servidor. */
export function ChipPendientes() {
  const { pendientes } = useSincronizacion()
  if (pendientes === 0) return null
  return (
    <span className="chip-aviso" role="status">
      <CloudUpload size={16} aria-hidden />
      {pendientes} por subir
    </span>
  )
}

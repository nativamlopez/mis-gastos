import { ReceiptText } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { GastoVista } from '../datos/gastos'
import { urlMiniatura } from '../lib/fotos'

/** URL temporal para mostrar un Blob; se libera sola. */
export function useUrlDeBlob(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) {
      setUrl(undefined)
      return
    }
    const nueva = URL.createObjectURL(blob)
    setUrl(nueva)
    return () => URL.revokeObjectURL(nueva)
  }, [blob])
  return url
}

/**
 * Miniatura de la lista: la foto pendiente del teléfono, o la miniatura del servidor.
 * Sin foto (o sin señal para traerla) muestra un recibo con borde punteado.
 */
export function Miniatura({ gasto }: { gasto: GastoVista }) {
  const local = useUrlDeBlob(gasto.fotoLocal)
  const [fallo, setFallo] = useState(false)
  const src = local ?? (gasto.tiene_foto && !fallo ? urlMiniatura(gasto) : undefined)

  if (!src) {
    return (
      <span className="miniatura vacia" aria-hidden>
        <ReceiptText size={22} />
      </span>
    )
  }
  return (
    <img
      className="miniatura"
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFallo(true)}
    />
  )
}

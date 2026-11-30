import { ReceiptText } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { GastoVista } from '../datos/gastos'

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

/** Miniatura de la lista; sin foto muestra un recibo con borde punteado. */
export function Miniatura({ gasto }: { gasto: GastoVista }) {
  const src = useUrlDeBlob(gasto.miniatura)
  if (!src) {
    return (
      <span className="miniatura vacia" aria-hidden>
        <ReceiptText size={22} />
      </span>
    )
  }
  return <img className="miniatura" src={src} alt="" decoding="async" />
}

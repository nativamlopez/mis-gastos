import { useEffect, useState } from 'react'
import { ErrorApp } from '../lib/errores'
import { abrirBD, avisar, suscribirCambios, type Imagen } from './bd'
import type { Gasto, MedioGuardado, MonedaGuardada } from './tipos'

// Copia de seguridad: todo lo del celular (gastos, fotos, medios de pago y monedas) en un ZIP:
//   respaldo.json        datos
//   fotos/{id}.jpg       fotos completas
//   miniaturas/{id}.jpg  miniaturas de la lista
// "Restaurar" reemplaza lo que hay en el celular por el contenido de la copia.

const VERSION = 1

interface Contenido {
  app: 'mis-gastos'
  version: number
  creado: string
  medios: MedioGuardado[]
  monedas: MonedaGuardada[]
  gastos: Gasto[]
}

export interface EstadoCopia {
  ultima: string | null // fecha ISO de la última copia
  cambios: number // cambios hechos desde entonces
}

export async function leerEstadoCopia(): Promise<EstadoCopia> {
  const bd = await abrirBD()
  const [ultima, cambios] = await Promise.all([bd.get('kv', 'ultimaCopia'), bd.get('kv', 'cambiosSinCopia')])
  return { ultima: (ultima as string | undefined) ?? null, cambios: (cambios as number | undefined) ?? 0 }
}

/** Estado de la copia, actualizado con cada cambio. */
export function useEstadoCopia(): EstadoCopia | null {
  const [estado, setEstado] = useState<EstadoCopia | null>(null)
  useEffect(() => {
    let vigente = true
    const leer = () => void leerEstadoCopia().then((e) => vigente && setEstado(e))
    leer()
    const dejar = suscribirCambios(leer)
    return () => {
      vigente = false
      dejar()
    }
  }, [])
  return estado
}

export async function crearRespaldo(): Promise<File> {
  const { zipSync, strToU8 } = await import('fflate')
  const bd = await abrirBD()
  const [medios, monedas, gastos, fotos, miniaturas] = await Promise.all([
    bd.getAll('medios'),
    bd.getAll('monedas'),
    bd.getAll('gastos'),
    bd.getAll('fotos'),
    bd.getAll('miniaturas'),
  ])
  const ahora = new Date()
  const contenido: Contenido = { app: 'mis-gastos', version: VERSION, creado: ahora.toISOString(), medios, monedas, gastos }

  const archivos: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    'respaldo.json': [strToU8(JSON.stringify(contenido)), { level: 6 }],
  }
  for (const f of fotos) archivos[`fotos/${f.id}.jpg`] = [new Uint8Array(f.datos), { level: 0 }]
  for (const m of miniaturas) archivos[`miniaturas/${m.id}.jpg`] = [new Uint8Array(m.datos), { level: 0 }]

  const p = (n: number) => String(n).padStart(2, '0')
  const sello = `${ahora.getFullYear()}-${p(ahora.getMonth() + 1)}-${p(ahora.getDate())}_${p(ahora.getHours())}${p(ahora.getMinutes())}`
  return new File([zipSync(archivos)], `mis-gastos-copia_${sello}.zip`, { type: 'application/zip' })
}

/** Se llama cuando la copia se guardó o se compartió. */
export async function marcarCopiaHecha(): Promise<void> {
  const bd = await abrirBD()
  await bd.put('kv', new Date().toISOString(), 'ultimaCopia')
  await bd.put('kv', 0, 'cambiosSinCopia')
  avisar()
}

/** Lee una copia sin aplicarla, para mostrar qué contiene antes de confirmar. */
export async function leerRespaldo(archivo: File): Promise<{ contenido: Contenido; entradas: Record<string, Uint8Array> }> {
  const { unzipSync, strFromU8 } = await import('fflate')
  let entradas: Record<string, Uint8Array>
  let contenido: Contenido
  try {
    entradas = unzipSync(new Uint8Array(await archivo.arrayBuffer()))
    contenido = JSON.parse(strFromU8(entradas['respaldo.json']))
  } catch {
    throw new ErrorApp('Ese archivo no es una copia de seguridad de Mis gastos.')
  }
  if (contenido?.app !== 'mis-gastos' || !Array.isArray(contenido.gastos) || !Array.isArray(contenido.medios) || !Array.isArray(contenido.monedas)) {
    throw new ErrorApp('Ese archivo no es una copia de seguridad de Mis gastos.')
  }
  if (contenido.version > VERSION) {
    throw new ErrorApp('La copia es de una versión más nueva de la app. Actualiza la app y vuelve a intentar.')
  }
  const codigos = new Set(contenido.monedas.map((m) => m.codigo))
  const valido = contenido.gastos.every(
    (g) => typeof g.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.fecha) && codigos.has(g.moneda_codigo),
  )
  if (!valido || !contenido.monedas.some((m) => m.por_defecto)) {
    throw new ErrorApp('La copia de seguridad está dañada: no se puede restaurar.')
  }
  return { contenido, entradas }
}

/** Reemplaza todo lo del celular por el contenido de la copia. */
export async function restaurarRespaldo(archivo: File): Promise<number> {
  const { contenido, entradas } = await leerRespaldo(archivo)
  const imagenes = (carpeta: string): Imagen[] =>
    Object.entries(entradas)
      .filter(([ruta]) => ruta.startsWith(`${carpeta}/`) && ruta.endsWith('.jpg'))
      .map(([ruta, datos]) => ({
        id: ruta.slice(carpeta.length + 1, -4),
        datos: datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength) as ArrayBuffer,
        tipo: 'image/jpeg',
      }))

  const bd = await abrirBD()
  const tx = bd.transaction(['gastos', 'medios', 'monedas', 'fotos', 'miniaturas', 'kv'], 'readwrite')
  await Promise.all([
    tx.objectStore('gastos').clear(),
    tx.objectStore('medios').clear(),
    tx.objectStore('monedas').clear(),
    tx.objectStore('fotos').clear(),
    tx.objectStore('miniaturas').clear(),
  ])
  for (const m of contenido.medios) await tx.objectStore('medios').put(m)
  for (const m of contenido.monedas) await tx.objectStore('monedas').put(m)
  for (const g of contenido.gastos) await tx.objectStore('gastos').put(g)
  for (const f of imagenes('fotos')) await tx.objectStore('fotos').put(f)
  for (const m of imagenes('miniaturas')) await tx.objectStore('miniaturas').put(m)
  // Lo restaurado es exactamente esa copia: no hay cambios pendientes de respaldar.
  await tx.objectStore('kv').put(contenido.creado, 'ultimaCopia')
  await tx.objectStore('kv').put(0, 'cambiosSinCopia')
  await tx.done
  avisar()
  return contenido.gastos.length
}

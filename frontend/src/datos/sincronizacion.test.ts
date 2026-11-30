import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Gasto, GastoDatos } from '../api/tipos'
import { abrirBD, cerrarBD } from './bd'
import { eliminarGasto, guardarGasto, listarGastos, type FiltroGastos } from './gastos'
import { estadoSincronizacion, guardarLocal, sincronizar } from './sincronizacion'

// Servidor falso con las mismas reglas que el backend: PUT idempotente por uuid,
// DELETE idempotente, 410 si se edita algo eliminado.
class ServidorFalso {
  gastos = new Map<string, Gasto & { eliminado?: boolean }>()
  fotos = new Map<string, Uint8Array>()
  conectado = true
  llamadas: string[] = []
  perderProximaRespuesta = false
  cortarAlSubirFoto = false
  rechazarId: string | null = null
  antesDeResponder: (() => Promise<void>) | null = null

  fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const metodo = init?.method ?? 'GET'
    this.llamadas.push(`${metodo} ${url.split('?')[0]}`)
    if (!this.conectado) throw new TypeError('Failed to fetch')
    if (this.cortarAlSubirFoto && url.endsWith('/foto') && metodo === 'POST') {
      this.cortarAlSubirFoto = false
      throw new TypeError('Failed to fetch') // se cortó la señal justo en la foto
    }
    const gancho = this.antesDeResponder
    this.antesDeResponder = null
    await gancho?.()
    if (init?.body instanceof FormData) return this.atenderFoto(url, init.body)
    const respuesta = this.atender(metodo, url, init?.body as string | undefined)
    if (this.perderProximaRespuesta) {
      this.perderProximaRespuesta = false
      throw new TypeError('Failed to fetch') // el servidor lo procesó, pero la respuesta no llegó
    }
    return respuesta
  }

  cantidad(metodo: string) {
    return this.llamadas.filter((l) => l.startsWith(metodo)).length
  }

  private async atenderFoto(url: string, formulario: FormData): Promise<Response> {
    const id = url.match(/\/api\/gastos\/([^/]+)\/foto$/)![1]
    const gasto = this.gastos.get(id)
    if (!gasto) return json(404, { detail: 'El gasto no existe.' })
    const archivo = formulario.get('foto') as Blob
    this.fotos.set(id, new Uint8Array(await archivo.arrayBuffer()))
    gasto.tiene_foto = true
    gasto.actualizado_en = new Date().toISOString()
    return json(200, gasto)
  }

  private atender(metodo: string, url: string, cuerpo?: string): Response {
    const u = new URL(url, 'http://servidor')
    const idFoto = u.pathname.match(/^\/api\/gastos\/([^/]+)\/foto$/)?.[1]
    if (metodo === 'DELETE' && idFoto) {
      this.fotos.delete(idFoto)
      const g = this.gastos.get(idFoto)
      if (g) g.tiene_foto = false
      return new Response(null, { status: 204 })
    }
    const id = u.pathname.match(/^\/api\/gastos\/([^/]+)$/)?.[1]
    if (id && id === this.rechazarId) return json(422, { detail: 'El medio de pago no existe.' })
    if (metodo === 'PUT' && id) {
      const previo = this.gastos.get(id)
      if (previo?.eliminado) return json(410, { detail: 'Este gasto fue eliminado.' })
      const datos = JSON.parse(cuerpo!) as GastoDatos
      const gasto: Gasto = {
        ...datos,
        id,
        tiene_foto: previo?.tiene_foto ?? false,
        creado_en: previo?.creado_en ?? datos.creado_en!,
        actualizado_en: new Date().toISOString(),
      }
      this.gastos.set(id, gasto)
      return json(200, gasto)
    }
    if (metodo === 'DELETE' && id) {
      const g = this.gastos.get(id)
      if (g) g.eliminado = true
      return new Response(null, { status: 204 })
    }
    if (metodo === 'GET' && u.pathname === '/api/gastos') {
      const desde = u.searchParams.get('desde')!
      const hasta = u.searchParams.get('hasta')!
      const lista = [...this.gastos.values()]
        .filter((g) => !g.eliminado && g.fecha >= desde && g.fecha <= hasta)
        .map(({ eliminado: _, ...g }) => g)
      return json(200, lista)
    }
    return json(404, { detail: 'No existe.' })
  }
}

function json(status: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })
}

function datos(cambios: Partial<GastoDatos> = {}): GastoDatos {
  return {
    fecha: '2026-11-20',
    monto: '85.50',
    moneda_codigo: 'BOB',
    medio_pago_id: 'medio-efectivo',
    es_oficina: true,
    nota: 'Taxi',
    creado_en: '2026-11-20T14:00:00.000Z',
    ...cambios,
  }
}

const noviembre: FiltroGastos = { desde: '2026-11-01', hasta: '2026-11-30', medioPagoId: '', tipo: 'todos' }
let servidor: ServidorFalso

beforeEach(async () => {
  await cerrarBD()
  globalThis.indexedDB = new IDBFactory() // base local vacía en cada test
  vi.unstubAllGlobals()
  servidor = new ServidorFalso()
  vi.stubGlobal('fetch', servidor.fetch)
})

/** El teléfono sabe que no tiene red (modo avión, sin cobertura). */
function sinRed(sin: boolean) {
  vi.stubGlobal('navigator', { onLine: !sin })
  servidor.conectado = !sin
}

describe('sin señal', () => {
  it('el gasto queda guardado en el teléfono como pendiente', async () => {
    servidor.conectado = false
    await guardarGasto('g1', datos())
    await sincronizar()

    expect(estadoSincronizacion().pendientes).toBe(1)
    const { gastos, sinConexion } = await listarGastos(noviembre)
    expect(sinConexion).toBe(true)
    expect(gastos).toMatchObject([{ id: 'g1', monto: '85.50', pendiente: true }])
  })

  it('al volver la señal se sube y deja de estar pendiente', async () => {
    servidor.conectado = false
    await guardarGasto('g1', datos())
    await sincronizar()

    servidor.conectado = true
    await sincronizar()

    expect(servidor.gastos.get('g1')).toMatchObject({ monto: '85.50', nota: 'Taxi' })
    expect(estadoSincronizacion().pendientes).toBe(0)
    const { gastos, sinConexion } = await listarGastos(noviembre)
    expect(sinConexion).toBe(false)
    expect(gastos).toMatchObject([{ id: 'g1', pendiente: false }])
  })

  it('muestra lo que ya se había descargado', async () => {
    await guardarGasto('g1', datos())
    await sincronizar()
    await listarGastos(noviembre)

    servidor.conectado = false
    const { gastos, sinConexion } = await listarGastos(noviembre)
    expect(sinConexion).toBe(true)
    expect(gastos.map((g) => g.id)).toEqual(['g1'])
  })
})

describe('cola', () => {
  it('editar antes de subir manda solo el estado final, con la hora de creación original', async () => {
    servidor.conectado = false
    await guardarLocal('g1', datos({ monto: '10.00' }))
    await guardarLocal('g1', datos({ monto: '20.00', creado_en: '2026-11-21T00:00:00.000Z' }))
    expect(estadoSincronizacion().pendientes).toBe(1)

    servidor.conectado = true
    await sincronizar()
    expect(servidor.cantidad('PUT')).toBe(1)
    expect(servidor.gastos.get('g1')).toMatchObject({ monto: '20.00', creado_en: '2026-11-20T14:00:00.000Z' })
  })

  it('sin red no se intenta subir', async () => {
    sinRed(true)
    await guardarGasto('g1', datos())
    await sincronizar()
    expect(servidor.llamadas).toEqual([])
    expect(estadoSincronizacion().pendientes).toBe(1)
  })

  it('crear y eliminar sin red: se olvida, no viaja nada', async () => {
    sinRed(true)
    await guardarGasto('g1', datos())
    await eliminarGasto('g1')
    expect((await listarGastos(noviembre)).gastos).toEqual([])
    expect(estadoSincronizacion().pendientes).toBe(0)

    sinRed(false)
    await sincronizar()
    expect(servidor.llamadas.filter((l) => !l.startsWith('GET'))).toEqual([])
    expect(servidor.gastos.size).toBe(0)
  })

  it('si ya se intentó subir, el borrado viaja igual (la respuesta pudo perderse)', async () => {
    servidor.perderProximaRespuesta = true
    await guardarLocal('g1', datos())
    await sincronizar()
    expect(servidor.gastos.has('g1')).toBe(true) // llegó, pero el teléfono no lo sabe

    await eliminarGasto('g1')
    await sincronizar()
    expect(servidor.gastos.get('g1')!.eliminado).toBe(true)
    expect(estadoSincronizacion().pendientes).toBe(0)
  })

  it('si se pierde la respuesta, el reintento no duplica el gasto', async () => {
    servidor.perderProximaRespuesta = true
    await guardarLocal('g1', datos())
    await sincronizar()
    expect(estadoSincronizacion().pendientes).toBe(1) // no supo que llegó
    expect(servidor.gastos.size).toBe(1)

    await sincronizar()
    expect(estadoSincronizacion().pendientes).toBe(0)
    expect(servidor.gastos.size).toBe(1)
    expect(servidor.cantidad('PUT')).toBe(2)
  })

  it('un cambio hecho mientras se sube no se pierde', async () => {
    await guardarLocal('g1', datos({ monto: '10.00' }))
    // Mientras viaja el primer PUT, el usuario edita el gasto.
    servidor.antesDeResponder = () => guardarGasto('g1', datos({ monto: '99.00' }))
    await sincronizar()
    await sincronizar()

    expect(servidor.gastos.get('g1')!.monto).toBe('99.00')
    expect(estadoSincronizacion().pendientes).toBe(0)
    expect((await listarGastos(noviembre)).gastos[0].monto).toBe('99.00')
  })

  it('sube en el orden en que se registró', async () => {
    servidor.conectado = false
    await guardarLocal('primero', datos())
    await guardarLocal('segundo', datos())
    await guardarLocal('primero', datos({ monto: '1.00' })) // editar no lo manda al final
    servidor.conectado = true
    await sincronizar()
    expect(servidor.llamadas).toEqual(['PUT /api/gastos/primero', 'PUT /api/gastos/segundo'])
  })

  it('eliminar un gasto ya subido lo quita al instante y luego en el servidor', async () => {
    await guardarGasto('g1', datos())
    await sincronizar()

    servidor.conectado = false
    await eliminarGasto('g1')
    expect((await listarGastos(noviembre)).gastos).toEqual([])
    expect(estadoSincronizacion().pendientes).toBe(1)

    servidor.conectado = true
    await sincronizar()
    expect(servidor.gastos.get('g1')!.eliminado).toBe(true)
    expect(estadoSincronizacion().pendientes).toBe(0)
  })
})

describe('fotos', () => {
  const bytes = new Uint8Array([0xff, 0xd8, 1, 2, 3, 4, 0xff, 0xd9])
  const foto = () => ({ tipo: 'subir' as const, blob: new Blob([bytes], { type: 'image/jpeg' }) })
  const fotosEnTelefono = async () => (await abrirBD()).count('fotos')

  it('sin señal la foto queda en el teléfono y se ve en la lista', async () => {
    sinRed(true)
    await guardarGasto('g1', datos(), foto())
    const [g] = (await listarGastos(noviembre)).gastos
    expect(g.tiene_foto).toBe(true)
    expect(new Uint8Array(await g.fotoLocal!.arrayBuffer())).toEqual(bytes)
    expect(await fotosEnTelefono()).toBe(1)
  })

  it('se sube primero el gasto y luego la foto; después se borra del teléfono', async () => {
    sinRed(true)
    await guardarGasto('g1', datos(), foto())
    sinRed(false)
    await sincronizar()

    expect(servidor.llamadas).toEqual(['PUT /api/gastos/g1', 'POST /api/gastos/g1/foto'])
    expect(servidor.fotos.get('g1')).toEqual(bytes)
    expect(await fotosEnTelefono()).toBe(0)
    const [g] = (await listarGastos(noviembre)).gastos
    expect(g).toMatchObject({ tiene_foto: true, pendiente: false })
    expect(g.fotoLocal).toBeUndefined()
  })

  it('si se corta la señal en la foto, todo queda pendiente y se reintenta', async () => {
    servidor.cortarAlSubirFoto = true
    await guardarLocal('g1', datos(), foto())
    await sincronizar()
    expect(estadoSincronizacion().pendientes).toBe(1)
    expect(await fotosEnTelefono()).toBe(1)

    await sincronizar()
    expect(servidor.fotos.get('g1')).toEqual(bytes)
    expect(servidor.gastos.size).toBe(1)
    expect(estadoSincronizacion().pendientes).toBe(0)
    expect(await fotosEnTelefono()).toBe(0)
  })

  it('editar el gasto sin tocar la foto pendiente no la pierde', async () => {
    sinRed(true)
    await guardarLocal('g1', datos(), foto())
    await guardarLocal('g1', datos({ nota: 'Otra nota' }))
    sinRed(false)
    await sincronizar()
    expect(servidor.fotos.get('g1')).toEqual(bytes)
    expect(servidor.gastos.get('g1')!.nota).toBe('Otra nota')
  })

  it('quitar la foto la borra del servidor', async () => {
    await guardarLocal('g1', datos(), foto())
    await sincronizar()
    await guardarLocal('g1', datos(), { tipo: 'quitar' })
    expect((await listarGastos(noviembre)).gastos[0].tiene_foto).toBe(false)

    await sincronizar()
    expect(servidor.llamadas.slice(-2)).toEqual(['PUT /api/gastos/g1', 'DELETE /api/gastos/g1/foto'])
    expect(servidor.fotos.has('g1')).toBe(false)
    expect(servidor.gastos.get('g1')!.tiene_foto).toBe(false)
  })

  it('eliminar el gasto borra su foto del teléfono', async () => {
    sinRed(true)
    await guardarGasto('g1', datos(), foto())
    await eliminarGasto('g1')
    expect(await fotosEnTelefono()).toBe(0)
  })
})

describe('respuestas del servidor', () => {
  it('410 (eliminado en el servidor): se quita del teléfono', async () => {
    await guardarGasto('g1', datos())
    await sincronizar()
    servidor.gastos.get('g1')!.eliminado = true

    await guardarGasto('g1', datos({ monto: '5.00' }))
    await sincronizar()
    expect(estadoSincronizacion().pendientes).toBe(0)
    expect((await listarGastos(noviembre)).gastos).toEqual([])
  })

  it('422 (dato rechazado): queda pendiente con el motivo y no frena a los demás', async () => {
    servidor.rechazarId = 'malo'
    await guardarLocal('malo', datos())
    await guardarLocal('bueno', datos())
    await sincronizar()

    expect(servidor.gastos.has('bueno')).toBe(true)
    expect(estadoSincronizacion().pendientes).toBe(1)
    const malo = (await listarGastos(noviembre)).gastos.find((g) => g.id === 'malo')
    expect(malo).toMatchObject({ pendiente: true, error: 'El medio de pago no existe.' })
  })

  it('lo eliminado en el servidor desaparece de la lista; lo pendiente se queda', async () => {
    await guardarGasto('remoto', datos())
    await sincronizar()
    servidor.conectado = false
    await guardarGasto('local', datos())
    servidor.conectado = true
    servidor.gastos.get('remoto')!.eliminado = true // lo borraron desde otro dispositivo

    servidor.rechazarId = 'local' // que siga pendiente
    await sincronizar()
    const ids = (await listarGastos(noviembre)).gastos.map((g) => g.id)
    expect(ids).toEqual(['local'])
  })
})

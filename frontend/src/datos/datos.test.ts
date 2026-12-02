import 'fake-indexeddb/auto'
import ExcelJS from 'exceljs'
import { IDBFactory } from 'fake-indexeddb'
import { unzipSync } from 'fflate'
import { openDB } from 'idb'
import { beforeEach, describe, expect, it } from 'vitest'
import { EnUso } from '../lib/errores'
import { abrirBD, cerrarBD } from './bd'
import { ajustes, leerCatalogos } from './catalogos'
import { prepararExport } from './exportar'
import { eliminarGasto, guardarGasto, listarGastos, obtenerGasto, type FiltroGastos } from './gastos'
import { crearRespaldo, leerEstadoCopia, marcarCopiaHecha, restaurarRespaldo } from './respaldo'
import type { GastoDatos } from './tipos'

const noviembre: FiltroGastos = { desde: '2026-11-01', hasta: '2026-11-30', medioPagoId: '', tipo: 'todos' }
const jpeg = (n: number) => new Blob([new Uint8Array([0xff, 0xd8, n, n, n, 0xff, 0xd9])], { type: 'image/jpeg' })
const conFoto = (n: number) => ({ tipo: 'poner' as const, foto: jpeg(n), miniatura: jpeg(n + 100) })

function datos(cambios: Partial<GastoDatos> = {}): GastoDatos {
  return {
    fecha: '2026-11-20',
    monto: '85.50',
    moneda_codigo: 'BOB',
    medio_pago_id: 'efectivo',
    es_oficina: true,
    nota: 'Taxi',
    ...cambios,
  }
}

beforeEach(async () => {
  await cerrarBD()
  globalThis.indexedDB = new IDBFactory() // celular "nuevo" en cada test
})

describe('catálogos', () => {
  it('arranca con las monedas y tarjetas por defecto', async () => {
    const { medios, monedas } = await leerCatalogos()
    expect(medios.map((m) => m.nombre)).toEqual([
      'Efectivo',
      'QR / Transferencia',
      'Wells Fargo',
      'Banco Unión',
      'Banco BISA',
    ])
    expect(monedas.map((m) => [m.codigo, m.simbolo, m.por_defecto])).toEqual([
      ['BOB', 'Bs', true],
      ['ARS', 'ARS', false],
      ['PYG', 'PYG', false],
      ['USD', 'USD', false],
    ])
  })

  it('un celular con la versión anterior recibe lo nuevo sin perder ni duplicar nada', async () => {
    // Base como la dejaba la versión 1 de la app, con un medio propio y BOB por defecto.
    const vieja = await openDB('mis-gastos-celular', 1, {
      upgrade(bd) {
        bd.createObjectStore('kv')
        bd.createObjectStore('gastos', { keyPath: 'id' }).createIndex('fecha', 'fecha')
        bd.createObjectStore('medios', { keyPath: 'id' })
        bd.createObjectStore('monedas', { keyPath: 'codigo' })
        bd.createObjectStore('fotos', { keyPath: 'id' })
        bd.createObjectStore('miniaturas', { keyPath: 'id' })
      },
    })
    await vieja.put('medios', { id: 'efectivo', nombre: 'Efectivo', ultimos4: null, activo: true, orden: 1 })
    await vieja.put('medios', { id: 'x', nombre: 'Banco Unión', ultimos4: '1234', activo: true, orden: 2 })
    await vieja.put('monedas', { codigo: 'BOB', nombre: 'Boliviano', simbolo: 'Bs', activo: true, por_defecto: true })
    await vieja.put('gastos', { ...datos(), id: 'g1', tiene_foto: false, creado_en: 'a', actualizado_en: 'a' })
    vieja.close()

    const { medios, monedas } = await leerCatalogos()
    expect(medios.map((m) => [m.nombre, m.orden])).toEqual([
      ['Efectivo', 1],
      ['Banco Unión', 2], // el que ya tenía, con sus últimos 4
      ['QR / Transferencia', 3],
      ['Wells Fargo', 4],
      ['Banco BISA', 5],
    ])
    expect(medios[1].ultimos4).toBe('1234')
    expect(monedas.map((m) => m.codigo)).toEqual(['BOB', 'ARS', 'PYG', 'USD'])
    expect((await obtenerGasto('g1')).monto).toBe('85.50')
  })

  it('no elimina un medio con gastos, sí uno sin gastos', async () => {
    await guardarGasto('g1', datos())
    await expect(ajustes.eliminarMedio('efectivo')).rejects.toThrow(
      new EnUso('Tiene 1 gasto. No se puede eliminar: desactívala con el interruptor.'),
    )
    await ajustes.eliminarMedio('qr-transferencia')
    expect((await leerCatalogos()).medios.map((m) => [m.nombre, m.num_gastos])).toEqual([
      ['Efectivo', 1],
      ['Wells Fargo', 0],
      ['Banco Unión', 0],
      ['Banco BISA', 0],
    ])
  })

  it('moneda por defecto: única, no se desactiva ni se elimina', async () => {
    await ajustes.crearMoneda('PEN', null)
    await ajustes.monedaPorDefecto('PEN')
    const { monedas } = await leerCatalogos()
    expect(monedas.filter((m) => m.por_defecto).map((m) => m.codigo)).toEqual(['PEN'])
    expect(monedas[0]).toMatchObject({ codigo: 'PEN', nombre: 'Sol peruano' })
    await expect(ajustes.editarMoneda('PEN', { activo: false })).rejects.toThrow('no se puede desactivar')
    await expect(ajustes.eliminarMoneda('PEN')).rejects.toThrow('No se puede eliminar la moneda por defecto.')
    await expect(ajustes.crearMoneda('USD', null)).rejects.toThrow('ya existe')
  })
})

describe('gastos', () => {
  it('guarda, edita (sin perder la foto) y elimina con su foto', async () => {
    await guardarGasto('g1', datos(), conFoto(1))
    const creado = await obtenerGasto('g1')
    await guardarGasto('g1', datos({ monto: '99.00' }))

    const editado = await obtenerGasto('g1')
    expect(editado).toMatchObject({ monto: '99.00', tiene_foto: true, creado_en: creado.creado_en })
    expect(new Uint8Array(await editado.foto!.arrayBuffer())).toEqual(new Uint8Array(await jpeg(1).arrayBuffer()))

    await eliminarGasto('g1')
    const bd = await abrirBD()
    expect([await bd.count('gastos'), await bd.count('fotos'), await bd.count('miniaturas')]).toEqual([0, 0, 0])
  })

  it('quitar la foto borra la foto y la miniatura', async () => {
    await guardarGasto('g1', datos(), conFoto(1))
    await guardarGasto('g1', datos(), { tipo: 'quitar' })
    expect((await obtenerGasto('g1')).tiene_foto).toBe(false)
    expect(await (await abrirBD()).count('fotos')).toBe(0)
  })

  it('filtra por período, medio y tipo, del más reciente al más antiguo', async () => {
    await guardarGasto('oct', datos({ fecha: '2026-10-31' }))
    await guardarGasto('a', datos({ fecha: '2026-11-02' }))
    await guardarGasto('b', datos({ fecha: '2026-11-05', es_oficina: false, medio_pago_id: 'qr-transferencia' }))
    await guardarGasto('otro', datos({ fecha: '2026-11-03', medio_pago_id: null, nota: 'Pagó el cliente' }))

    const ids = async (f: Partial<FiltroGastos>) => (await listarGastos({ ...noviembre, ...f })).map((g) => g.id)
    expect(await ids({})).toEqual(['b', 'otro', 'a'])
    expect(await ids({ tipo: 'personal' })).toEqual(['b'])
    expect(await ids({ medioPagoId: 'otro' })).toEqual(['otro'])
    expect(await ids({ desde: '2026-10-28', hasta: '2026-11-02' })).toEqual(['a', 'oct'])
  })

  it('la lista trae la miniatura, no la foto completa', async () => {
    await guardarGasto('g1', datos(), conFoto(1))
    const [g] = await listarGastos(noviembre)
    expect(g.foto).toBeUndefined()
    expect(new Uint8Array(await g.miniatura!.arrayBuffer())).toEqual(new Uint8Array(await jpeg(101).arrayBuffer()))
  })
})

describe('exportar a Excel (en el celular)', () => {
  it('ZIP con el Excel (columnas, totales por moneda) y la carpeta de fotos', async () => {
    await ajustes.editarMedio('efectivo', { ultimos4: '0451' })
    await guardarGasto('aaaaaaaa-1', datos({ fecha: '2026-11-02', monto: '480.00' }), conFoto(1))
    await guardarGasto('bbbbbbbb-2', datos({ fecha: '2026-11-01', monto: '120.00', moneda_codigo: 'USD', es_oficina: false }))
    await guardarGasto('cccccccc-3', datos({ fecha: '2026-11-03', monto: '45.50', medio_pago_id: null, nota: 'Pagó el cliente' }))

    const { zip: archivo, csv } = await prepararExport(noviembre)
    expect(csv.name).toBe('gastos_2026-11-01_2026-11-30.csv')
    expect((await csv.text()).replace('\uFEFF', '').split('\r\n').slice(0, 3)).toEqual([
      '"Fecha";"Nota";"Medio de pago";"Últimos 4";"Moneda";"Monto";"Oficina"',
      '"01/11/2026";"Taxi";"Efectivo";"0451";"USD";"120,00";"No"',
      '"02/11/2026";"Taxi";"Efectivo";"0451";"Bs";"480,00";"Sí"',
    ])
    expect(archivo.name).toBe('gastos_2026-11-01_2026-11-30.zip')
    const zip = unzipSync(new Uint8Array(await archivo.arrayBuffer()))
    expect(Object.keys(zip).sort()).toEqual(['fotos/2026-11-02_aaaaaaaa.jpg', 'gastos_2026-11-01_2026-11-30.xlsx'])

    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(zip['gastos_2026-11-01_2026-11-30.xlsx'].buffer as ArrayBuffer)
    const hoja = libro.getWorksheet('Gastos')!
    const fila = (n: number) => (hoja.getRow(n).values as unknown[]).slice(1, 8)
    expect(fila(1)).toEqual(['Fecha', 'Nota', 'Medio de pago', 'Últimos 4', 'Moneda', 'Monto', 'Oficina'])
    expect(fila(2)).toEqual([new Date(Date.UTC(2026, 10, 1)), 'Taxi', 'Efectivo', '0451', 'USD', 120, 'No'])
    expect(fila(3).slice(1)).toEqual(['Taxi', 'Efectivo', '0451', 'Bs', 480, 'Sí'])
    expect(fila(4).slice(1)).toEqual(['Pagó el cliente', 'Otro', undefined, 'Bs', 45.5, 'Sí'])
    expect(hoja.getCell('H3').value).toEqual({ text: 'Ver foto', hyperlink: 'fotos/2026-11-02_aaaaaaaa.jpg' })
    expect(hoja.getCell('F2').numFmt).toBe('#,##0.00')
    expect(hoja.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })

    expect(hoja.getCell('A6').value).toBe('Totales por moneda')
    expect([7, 8, 9].map((r) => [5, 6, 7].map((c) => hoja.getCell(r, c).value))).toEqual([
      ['Moneda', 'De oficina', 'Personales'],
      ['Bs', 525.5, 0],
      ['USD', 0, 120],
    ])
  })
})

describe('copia de seguridad', () => {
  it('cuenta los cambios sin copia y se pone en cero al hacerla', async () => {
    expect(await leerEstadoCopia()).toEqual({ ultima: null, cambios: 0 })
    await guardarGasto('g1', datos())
    await guardarGasto('g2', datos())
    expect((await leerEstadoCopia()).cambios).toBe(2)
    await marcarCopiaHecha()
    const estado = await leerEstadoCopia()
    expect(estado.cambios).toBe(0)
    expect(estado.ultima).not.toBeNull()
  })

  it('restaurar en otro celular deja todo igual (gastos, fotos y catálogos)', async () => {
    await ajustes.crearMedio('Visa BNB', '4521')
    await guardarGasto('g1', datos(), conFoto(7))
    await guardarGasto('g2', datos({ medio_pago_id: null, nota: 'Otro' }))
    const copia = await crearRespaldo()
    expect(copia.name).toMatch(/^mis-gastos-copia_\d{4}-\d{2}-\d{2}_\d{4}\.zip$/)
    const antes = await leerCatalogos()

    // Celular nuevo (o se borraron los datos).
    await cerrarBD()
    globalThis.indexedDB = new IDBFactory()
    await guardarGasto('basura', datos())

    expect(await restaurarRespaldo(copia)).toBe(2)
    expect((await listarGastos(noviembre)).map((g) => g.id).sort()).toEqual(['g1', 'g2'])
    const g1 = await obtenerGasto('g1')
    expect(new Uint8Array(await g1.foto!.arrayBuffer())).toEqual(new Uint8Array(await jpeg(7).arrayBuffer()))
    expect(await leerCatalogos()).toEqual(antes)
    expect((await leerEstadoCopia()).cambios).toBe(0)
  })

  it('rechaza un archivo que no es una copia', async () => {
    const falso = new File([new Uint8Array([1, 2, 3])], 'foto.zip')
    await expect(restaurarRespaldo(falso)).rejects.toThrow('no es una copia de seguridad de Mis gastos')
    await guardarGasto('g1', datos())
    expect(await (await abrirBD()).count('gastos')).toBe(1) // no tocó nada
  })
})

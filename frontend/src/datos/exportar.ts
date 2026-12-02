import { leerCatalogos } from './catalogos'
import { gastosParaExportar, type FiltroGastos } from './gastos'

// Exportar: el celular arma un ZIP con gastos_{desde}_{hasta}.xlsx y la carpeta fotos/
// (mismos filtros que "Mis gastos"). Las librerías se cargan solo al exportar.

const COLUMNAS: [string, number][] = [
  ['Fecha', 12],
  ['Nota', 42],
  ['Medio de pago', 24],
  ['Últimos 4', 11],
  ['Moneda', 10],
  ['Monto', 15],
  ['Oficina', 10],
  ['Foto', 11],
]
const FORMATO_MONTO = '#,##0.00'
const TEAL = 'FF0F766E'

export interface Exportacion {
  zip: File // Excel + fotos
  csv: File // solo la planilla, para compartir donde el navegador no acepta ZIP
}

/** CSV para Excel en español: separado por ; con coma decimal y marca UTF-8 (acentos). */
function aCSV(filas: (string | null)[][]): string {
  const celda = (v: string | null) => `"${(v ?? '').replace(/"/g, '""')}"`
  return '\uFEFF' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n'
}

export async function prepararExport(filtro: FiltroGastos): Promise<Exportacion> {
  const [{ default: ExcelJS }, { zipSync }] = await Promise.all([import('exceljs'), import('fflate')])
  const [gastos, { medios, monedas }] = await Promise.all([gastosParaExportar(filtro), leerCatalogos()])
  const medioPorId = new Map(medios.map((m) => [m.id, m]))
  const simbolo = new Map(monedas.map((m) => [m.codigo, m.simbolo]))
  const base = `gastos_${filtro.desde}_${filtro.hasta}`

  const archivos: Record<string, [Uint8Array, { level: 0 | 6 }]> = {}
  const libro = new ExcelJS.Workbook()
  const hoja = libro.addWorksheet('Gastos', { views: [{ state: 'frozen', ySplit: 1 }] })
  hoja.columns = COLUMNAS.map(([header, width]) => ({ header, width }))
  hoja.getRow(1).eachCell((celda) => {
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } }
  })

  const filasCSV: (string | null)[][] = [COLUMNAS.slice(0, 7).map(([titulo]) => titulo)]
  for (const g of gastos) {
    const medio = g.medio_pago_id ? medioPorId.get(g.medio_pago_id) : undefined
    const [a, m, d] = g.fecha.split('-').map(Number)
    const fila = hoja.addRow([
      new Date(Date.UTC(a, m - 1, d)),
      g.nota,
      g.medio_pago_id === null ? 'Otro' : (medio?.nombre ?? '—'),
      medio?.ultimos4 ?? null, // texto: conserva ceros
      simbolo.get(g.moneda_codigo) ?? g.moneda_codigo,
      Number(g.monto),
      g.es_oficina ? 'Sí' : 'No',
      null,
    ])
    filasCSV.push([
      `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`,
      g.nota,
      g.medio_pago_id === null ? 'Otro' : (medio?.nombre ?? '—'),
      medio?.ultimos4 ?? null,
      simbolo.get(g.moneda_codigo) ?? g.moneda_codigo,
      g.monto.replace('.', ','),
      g.es_oficina ? 'Sí' : 'No',
    ])
    fila.getCell(1).numFmt = 'dd/mm/yyyy'
    fila.getCell(6).numFmt = FORMATO_MONTO
    if (g.foto) {
      let ruta = `fotos/${g.fecha}_${g.id.slice(0, 8)}.jpg`
      if (archivos[ruta]) ruta = `fotos/${g.fecha}_${g.id}.jpg`
      archivos[ruta] = [new Uint8Array(await g.foto.arrayBuffer()), { level: 0 }] // JPEG ya comprimido
      const celda = fila.getCell(8)
      celda.value = { text: 'Ver foto', hyperlink: ruta }
      celda.font = { color: { argb: 'FF0563C1' }, underline: true }
    }
  }
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: gastos.length + 1, column: COLUMNAS.length } }

  // Totales por moneda, separados en oficina y personal (sin tipo de cambio).
  const inicio = gastos.length + 3
  hoja.getCell(inicio, 1).value = 'Totales por moneda'
  hoja.getCell(inicio, 1).font = { bold: true, size: 12 }
  if (gastos.length === 0) {
    hoja.getCell(inicio + 1, 1).value = 'No hay gastos en este período.'
  } else {
    const sumas = new Map<string, [number, number]>() // centavos: [oficina, personal]
    for (const g of gastos) {
      const par = sumas.get(g.moneda_codigo) ?? [0, 0]
      par[g.es_oficina ? 0 : 1] += Math.round(Number(g.monto) * 100)
      sumas.set(g.moneda_codigo, par)
    }
    ;['Moneda', 'De oficina', 'Personales'].forEach((titulo, i) => {
      const celda = hoja.getCell(inicio + 1, 5 + i)
      celda.value = titulo
      celda.font = { bold: true, color: { argb: TEAL } }
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4F1' } }
    })
    const orden = monedas.map((m) => m.codigo) // la de por defecto primero
    const codigos = [...sumas.keys()].sort((x, y) => orden.indexOf(x) - orden.indexOf(y) || x.localeCompare(y))
    codigos.forEach((codigo, i) => {
      const [oficina, personal] = sumas.get(codigo)!
      const fila = inicio + 2 + i
      hoja.getCell(fila, 5).value = simbolo.get(codigo) ?? codigo
      hoja.getCell(fila, 5).font = { bold: true }
      hoja.getCell(fila, 6).value = oficina / 100
      hoja.getCell(fila, 7).value = personal / 100
      hoja.getCell(fila, 6).numFmt = FORMATO_MONTO
      hoja.getCell(fila, 7).numFmt = FORMATO_MONTO
    })
  }

  archivos[`${base}.xlsx`] = [new Uint8Array(await libro.xlsx.writeBuffer()), { level: 6 }]
  const zip = zipSync(archivos)
  return {
    zip: new File([zip], `${base}.zip`, { type: 'application/zip' }),
    csv: new File([aCSV(filasCSV)], `${base}.csv`, { type: 'text/csv' }),
  }
}

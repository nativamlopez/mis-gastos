import { CalendarRange, ChevronDown, ChevronUp, Settings } from 'lucide-react'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Segmentado, Selector } from '../componentes/controles'
import { Miniatura } from '../componentes/Miniatura'
import { revisionActual, suscribirCambios } from '../datos/bd'
import { useCatalogos } from '../datos/catalogos'
import { listarGastos, type GastoVista } from '../datos/gastos'
import type { MedioPago, Moneda } from '../datos/tipos'
import { mensajeDeError } from '../lib/errores'
import { fechaConDia, hoyISO } from '../lib/fechas'
import { aCentavos, cantidadGastos, deCentavos, etiquetaMedio, formatearMonto } from '../lib/formato'
import { ir } from '../lib/ruta'
import { BotonExcel } from './BotonExcel'
import { aFiltroGastos, etiquetaPeriodo, rangoDelPeriodo, type FiltroPantalla, type Periodo } from './filtro'

interface Props {
  filtro: FiltroPantalla
  onFiltro: (f: FiltroPantalla) => void
}

export function MisGastos({ filtro, onFiltro }: Props) {
  const { medios, monedas } = useCatalogos()
  // Cambia con cada guardado, eliminación o restauración: la lista se vuelve a leer.
  const revision = useSyncExternalStore(suscribirCambios, revisionActual)
  const [gastos, setGastos] = useState<GastoVista[] | null>(null)
  const [error, setError] = useState('')
  const [panelAbierto, setPanelAbierto] = useState(false)

  const claveConsulta = JSON.stringify(aFiltroGastos(filtro))

  useEffect(() => {
    let vigente = true
    setError('')
    listarGastos(JSON.parse(claveConsulta))
      .then((g) => vigente && setGastos(g))
      .catch((e) => vigente && setError(mensajeDeError(e)))
    return () => {
      vigente = false
    }
  }, [claveConsulta, revision])

  const medioPorId = useMemo(() => new Map(medios.map((m) => [m.id, m])), [medios])
  const monedaPorCodigo = useMemo(() => new Map(monedas.map((m) => [m.codigo, m])), [monedas])
  const simbolo = (codigo: string) => monedaPorCodigo.get(codigo)?.simbolo ?? codigo

  return (
    <main className="pantalla">
      <header className="encabezado">
        <h1>Mis gastos</h1>
        <div className="encabezado-acciones">
          <button type="button" className="boton-icono con-borde" aria-label="Ajustes" onClick={() => ir('#/ajustes')}>
            <Settings size={22} />
          </button>
          <BotonExcel filtro={JSON.parse(claveConsulta)} hayGastos={(gastos?.length ?? 0) > 0} />
        </div>
      </header>

      <section className="filtros" aria-label="Filtros">
        <div className="filtros-fila">
          <button
            type="button"
            className="boton-periodo"
            aria-expanded={panelAbierto}
            aria-label={`Período: ${etiquetaPeriodo(filtro)}`}
            onClick={() => setPanelAbierto((a) => !a)}
          >
            <CalendarRange size={18} aria-hidden />
            <span>{etiquetaPeriodo(filtro)}</span>
            {panelAbierto ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
          </button>
          <Selector
            aria-label="Medio de pago"
            value={filtro.medioPagoId}
            onChange={(e) => onFiltro({ ...filtro, medioPagoId: e.target.value })}
          >
            <option value="">Todas las tarjetas</option>
            {medios.map((m) => (
              <option key={m.id} value={m.id}>
                {etiquetaMedio(m.nombre, m.ultimos4)}
                {m.activo ? '' : ' (inactiva)'}
              </option>
            ))}
            <option value="otro">Otro</option>
          </Selector>
        </div>
        {panelAbierto && (
          <PanelPeriodo
            filtro={filtro}
            onListo={(cambios) => {
              onFiltro({ ...filtro, ...cambios })
              setPanelAbierto(false)
            }}
          />
        )}

        <Segmentado
          etiqueta="Tipo de gasto"
          valor={filtro.tipo}
          onCambiar={(tipo) => onFiltro({ ...filtro, tipo })}
          opciones={[
            { valor: 'todos', texto: 'Todos' },
            { valor: 'oficina', texto: 'Oficina' },
            { valor: 'personal', texto: 'Personal' },
          ]}
        />
      </section>

      {error && <p className="tarjeta vacio">{error}</p>}

      {!error && gastos === null && <p className="vacio">Cargando…</p>}

      {!error && gastos !== null && (
        <>
          <Totales gastos={gastos} monedas={monedas} />
          {gastos.length === 0 ? (
            <p className="tarjeta vacio">No hay gastos en este período.</p>
          ) : (
            porDia(gastos).map(([fecha, delDia]) => (
              <section key={fecha} className="dia-gastos" aria-label={fechaConDia(fecha)}>
                <h2 className="dia-titulo">
                  <span>{fechaConDia(fecha)}</span>
                  <span>{cantidadGastos(delDia.length)}</span>
                </h2>
                <ul className="tarjeta lista-gastos">
                  {delDia.map((g) => (
                    <li key={g.id}>
                      <FilaGasto
                        gasto={g}
                        medio={g.medio_pago_id ? medioPorId.get(g.medio_pago_id) : undefined}
                        simbolo={simbolo(g.moneda_codigo)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </main>
  )
}

/** Agrupa la lista (ya ordenada del más reciente al más antiguo) por día. */
function porDia(gastos: GastoVista[]): [string, GastoVista[]][] {
  const grupos = new Map<string, GastoVista[]>()
  for (const g of gastos) grupos.set(g.fecha, [...(grupos.get(g.fecha) ?? []), g])
  return [...grupos]
}

function FilaGasto({ gasto, medio, simbolo }: { gasto: GastoVista; medio?: MedioPago; simbolo: string }) {
  const nombreMedio = gasto.medio_pago_id === null ? 'Otro' : medio ? etiquetaMedio(medio.nombre, medio.ultimos4) : '—'
  return (
    <button type="button" className="fila-gasto" onClick={() => ir(`#/gastos/${gasto.id}`)}>
      <Miniatura key={gasto.actualizado_en} gasto={gasto} />
      <span className="gasto-texto">
        <span className={`gasto-nota ${gasto.nota ? '' : 'sin-nota'}`}>{gasto.nota || 'Sin nota'}</span>
        <span className="gasto-detalle">{nombreMedio}</span>
      </span>
      <span className="gasto-lado">
        <span className="gasto-monto">
          {simbolo} {formatearMonto(gasto.monto)}
        </span>
        <span className="etiquetas-gasto">
          <span className={`etiqueta-tipo ${gasto.es_oficina ? 'oficina' : 'personal'}`}>
            {gasto.es_oficina ? 'Oficina' : 'Personal'}
          </span>
        </span>
      </span>
    </button>
  )
}

function Totales({ gastos, monedas }: { gastos: GastoVista[]; monedas: Moneda[] }) {
  const { oficina, personal } = useMemo(() => {
    const oficina = new Map<string, number>()
    const personal = new Map<string, number>()
    for (const g of gastos) {
      const destino = g.es_oficina ? oficina : personal
      destino.set(g.moneda_codigo, (destino.get(g.moneda_codigo) ?? 0) + aCentavos(g.monto))
    }
    return { oficina, personal }
  }, [gastos])

  // La moneda por defecto primero; el resto por código.
  const orden = (a: string, b: string) => {
    const pa = monedas.find((m) => m.codigo === a)?.por_defecto ? 0 : 1
    const pb = monedas.find((m) => m.codigo === b)?.por_defecto ? 0 : 1
    return pa - pb || a.localeCompare(b)
  }
  const simbolo = (codigo: string) => monedas.find((m) => m.codigo === codigo)?.simbolo ?? codigo

  const columna = (titulo: string, sumas: Map<string, number>) => (
    <div>
      <h2>{titulo}</h2>
      {sumas.size === 0 ? (
        <p className="total-vacio">—</p>
      ) : (
        <ul>
          {[...sumas.keys()].sort(orden).map((codigo) => (
            <li key={codigo} className="total-monto">
              {simbolo(codigo)} {formatearMonto(deCentavos(sumas.get(codigo)!))}
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  return (
    <section className="tarjeta totales" aria-label="Totales del período">
      {columna('De oficina', oficina)}
      {columna('Personales', personal)}
      {gastos.length > 0 && <p className="cantidad-gastos">{cantidadGastos(gastos.length)} en el período</p>}
    </section>
  )
}

function PanelPeriodo({
  filtro,
  onListo,
}: {
  filtro: FiltroPantalla
  onListo: (cambios: Pick<FiltroPantalla, 'periodo' | 'desde' | 'hasta'>) => void
}) {
  const actual = rangoDelPeriodo(filtro)
  const [periodo, setPeriodo] = useState<Periodo>(filtro.periodo)
  const [desde, setDesde] = useState(actual.desde)
  const [hasta, setHasta] = useState(actual.hasta)
  const [error, setError] = useState('')

  const opciones: { valor: Periodo; texto: string }[] = [
    { valor: 'este', texto: 'Este mes' },
    { valor: 'pasado', texto: 'Mes pasado' },
    { valor: 'elegir', texto: 'Elegir fechas' },
  ]

  function listo() {
    if (periodo === 'elegir') {
      if (!desde || !hasta) return setError('Elige las dos fechas.')
      if (desde > hasta) return setError('«Desde» no puede ser posterior a «Hasta».')
    }
    onListo({ periodo, desde, hasta })
  }

  return (
    <div className="tarjeta panel-periodo">
      <div className="opciones-periodo" role="radiogroup" aria-label="Período">
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            className="opcion"
            role="radio"
            aria-checked={periodo === o.valor}
            onClick={() => {
              setPeriodo(o.valor)
              setError('')
            }}
          >
            {o.texto}
          </button>
        ))}
      </div>
      {periodo === 'elegir' && (
        <div className="rango-fechas">
          <label className="campo">
            <span className="etiqueta">Desde</span>
            <input
              type="date"
              className="entrada"
              value={desde}
              max={hoyISO()}
              onChange={(e) => {
                setDesde(e.target.value)
                setError('')
              }}
            />
          </label>
          <label className="campo">
            <span className="etiqueta">Hasta</span>
            <input
              type="date"
              className="entrada"
              value={hasta}
              onChange={(e) => {
                setHasta(e.target.value)
                setError('')
              }}
            />
          </label>
        </div>
      )}
      {error && <p className="error-campo">{error}</p>}
      <button type="button" className="boton-principal" onClick={listo}>
        Listo
      </button>
    </div>
  )
}

import { CalendarRange, ChevronDown, ChevronUp, CloudUpload, Settings, WifiOff } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { mensajeDeError } from '../api/cliente'
import type { MedioPago, Moneda } from '../api/tipos'
import { Segmentado, Selector } from '../componentes/controles'
import { Miniatura } from '../componentes/Miniatura'
import { useCatalogos } from '../datos/catalogos'
import { leerGastosLocales, listarGastos, type GastoVista } from '../datos/gastos'
import { useSincronizacion } from '../datos/useSincronizacion'
import { fechaCorta, hoyISO } from '../lib/fechas'
import { aCentavos, deCentavos, etiquetaMedio, formatearMonto } from '../lib/formato'
import { ir } from '../lib/ruta'
import { BotonExcel } from './BotonExcel'
import { aFiltroGastos, etiquetaPeriodo, rangoDelPeriodo, type FiltroPantalla, type Periodo } from './filtro'

interface Props {
  filtro: FiltroPantalla
  onFiltro: (f: FiltroPantalla) => void
}

export function MisGastos({ filtro, onFiltro }: Props) {
  const { medios, monedas } = useCatalogos()
  const { revision } = useSincronizacion()
  const [gastos, setGastos] = useState<GastoVista[] | null>(null)
  const [sinConexion, setSinConexion] = useState(false)
  const [error, setError] = useState('')
  const [intento, setIntento] = useState(0)
  const [panelAbierto, setPanelAbierto] = useState(false)

  const claveConsulta = JSON.stringify(aFiltroGastos(filtro))

  // Al cambiar el filtro: servidor (si hay señal) + lo del teléfono.
  useEffect(() => {
    const control = new AbortController()
    setError('')
    listarGastos(JSON.parse(claveConsulta), control.signal)
      .then((r) => {
        setGastos(r.gastos)
        setSinConexion(r.sinConexion)
      })
      .catch((e) => {
        if (!control.signal.aborted) setError(mensajeDeError(e))
      })
    return () => control.abort()
  }, [claveConsulta, intento])

  // Cuando avanza la subida (o se guarda algo), se vuelve a leer lo del teléfono:
  // así se van apagando las nubes. Si estaba sin conexión, se reintenta con el servidor.
  useEffect(() => {
    if (revision === 0) return
    if (sinConexion) {
      setIntento((n) => n + 1)
      return
    }
    let vigente = true
    void leerGastosLocales(JSON.parse(claveConsulta)).then((g) => vigente && setGastos(g))
    return () => {
      vigente = false
    }
  }, [revision]) // solo reacciona a la revisión: el filtro ya lo maneja el efecto anterior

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
        <button
          type="button"
          className="boton-periodo"
          aria-expanded={panelAbierto}
          onClick={() => setPanelAbierto((a) => !a)}
        >
          <CalendarRange size={20} aria-hidden />
          <span>{etiquetaPeriodo(filtro)}</span>
          {panelAbierto ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}
        </button>
        {panelAbierto && (
          <PanelPeriodo
            filtro={filtro}
            onListo={(cambios) => {
              onFiltro({ ...filtro, ...cambios })
              setPanelAbierto(false)
            }}
          />
        )}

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

      {error && (
        <div className="tarjeta centrado" style={{ minHeight: 0 }}>
          <p>{error}</p>
          <button type="button" className="boton-secundario" onClick={() => setIntento((n) => n + 1)}>
            Reintentar
          </button>
        </div>
      )}

      {!error && sinConexion && (
        <p className="aviso" role="status">
          <WifiOff size={18} aria-hidden />
          Sin conexión. Se muestran los gastos guardados en este teléfono.
        </p>
      )}

      {!error && gastos === null && <p className="vacio">Cargando…</p>}

      {!error && gastos !== null && (
        <>
          <Totales gastos={gastos} monedas={monedas} />
          {gastos.length === 0 ? (
            <p className="tarjeta vacio">No hay gastos en este período.</p>
          ) : (
            <ul className="tarjeta lista-gastos">
              {gastos.map((g) => (
                <li key={g.id}>
                  <FilaGasto gasto={g} medio={g.medio_pago_id ? medioPorId.get(g.medio_pago_id) : undefined} simbolo={simbolo(g.moneda_codigo)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}

function FilaGasto({ gasto, medio, simbolo }: { gasto: GastoVista; medio?: MedioPago; simbolo: string }) {
  const nombreMedio = gasto.medio_pago_id === null ? 'Otro' : medio ? etiquetaMedio(medio.nombre, medio.ultimos4) : '—'
  return (
    <button type="button" className="fila-gasto" onClick={() => ir(`#/gastos/${gasto.id}`)}>
      <Miniatura key={gasto.actualizado_en} gasto={gasto} />
      <span className="gasto-texto">
        <span className={`gasto-nota ${gasto.nota ? '' : 'sin-nota'}`}>{gasto.nota || 'Sin nota'}</span>
        {gasto.error ? (
          <span className="gasto-detalle error">No se pudo subir · toca para corregir</span>
        ) : (
          <span className="gasto-detalle">
            {fechaCorta(gasto.fecha)} · {nombreMedio}
          </span>
        )}
      </span>
      <span className="gasto-lado">
        <span className="gasto-monto">
          {simbolo} {formatearMonto(gasto.monto)}
        </span>
        <span className="etiquetas-gasto">
          {gasto.pendiente && (
            <span className="nube-pendiente" title="Pendiente de subir">
              <CloudUpload size={14} aria-hidden />
              <span className="visualmente-oculto">Pendiente de subir</span>
            </span>
          )}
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

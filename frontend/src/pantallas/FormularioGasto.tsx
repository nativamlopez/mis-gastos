import { Briefcase, CalendarDays, Camera, ImageOff, RefreshCw, User, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Selector } from '../componentes/controles'
import { useUrlDeBlob } from '../componentes/Miniatura'
import { useToast } from '../componentes/Toast'
import { useCatalogos } from '../datos/catalogos'
import type { CambioFoto, GastoVista } from '../datos/gastos'
import type { GastoDatos } from '../datos/tipos'
import { mensajeDeError } from '../lib/errores'
import { fechaConDia, horaActual, hoyISO } from '../lib/fechas'
import { comprimirFoto } from '../lib/fotos'
import { etiquetaMedio, formatearMonto, parsearMonto } from '../lib/formato'
import { guardarUltimoUsado, leerUltimoUsado } from '../lib/preferencias'

const OTRO = 'otro'
const MAX_NOTA = 140

interface Props {
  /** Gasto a editar; sin él, es un gasto nuevo. */
  inicial?: GastoVista
  textoBoton: string
  enviar: (datos: GastoDatos, cambioFoto?: CambioFoto) => Promise<void>
  /** Contenido debajo del botón principal (p. ej. "Eliminar gasto"). */
  pie?: ReactNode
}

type EstadoFoto =
  | { tipo: 'ninguna' }
  | { tipo: 'existente' } // la que ya tenía el gasto
  | { tipo: 'nueva'; foto: Blob; miniatura: Blob }

interface Errores {
  monto?: string
  medio?: string
  nota?: string
  fecha?: string
}

export function FormularioGasto({ inicial, textoBoton, enviar, pie }: Props) {
  const { medios, monedas } = useCatalogos()
  const toast = useToast()
  const [ultimo] = useState(leerUltimoUsado)

  const [montoTexto, setMontoTexto] = useState(inicial ? formatearMonto(inicial.monto) : '')
  // null = todavía sin elegir: se usa el valor por defecto calculado abajo.
  const [monedaElegida, setMonedaElegida] = useState<string | null>(inicial?.moneda_codigo ?? null)
  const [medioElegido, setMedioElegido] = useState<string | null>(
    inicial ? (inicial.medio_pago_id ?? OTRO) : null,
  )
  const [esOficina, setEsOficina] = useState(inicial?.es_oficina ?? true)
  const [nota, setNota] = useState(inicial?.nota ?? '')
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO())
  const [eligiendoFecha, setEligiendoFecha] = useState(false)
  const [errores, setErrores] = useState<Errores>({})
  const [guardando, setGuardando] = useState(false)
  const [foto, setFoto] = useState<EstadoFoto>(inicial?.tiene_foto ? { tipo: 'existente' } : { tipo: 'ninguna' })
  const [procesandoFoto, setProcesandoFoto] = useState(false)
  const camaraRef = useRef<HTMLInputElement>(null)
  const montoRef = useRef<HTMLInputElement>(null)
  const fechaRef = useRef<HTMLInputElement>(null)
  const hora = useHora()

  // Opciones: solo lo activo, más lo que ya tenía el gasto que se edita (aunque esté inactivo).
  const opcionesMoneda = monedas.filter((m) => m.activo || m.codigo === inicial?.moneda_codigo)
  const opcionesMedio = medios.filter((m) => m.activo || m.id === inicial?.medio_pago_id)

  const monedaPorDefecto =
    opcionesMoneda.find((m) => m.codigo === ultimo.moneda)?.codigo ??
    opcionesMoneda.find((m) => m.por_defecto)?.codigo ??
    opcionesMoneda[0]?.codigo ??
    ''
  const medioPorDefecto =
    ultimo.medio === OTRO || opcionesMedio.some((m) => m.id === ultimo.medio) ? ultimo.medio! : ''

  const moneda = monedaElegida ?? monedaPorDefecto
  const medio = medioElegido ?? medioPorDefecto
  const esOtro = medio === OTRO
  const hoy = hoyISO()

  function limpiarError(campo: keyof Errores) {
    if (errores[campo]) setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  async function alElegirFoto(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = '' // permite volver a elegir la misma foto
    if (!archivo) return
    setProcesandoFoto(true)
    try {
      setFoto({ tipo: 'nueva', ...(await comprimirFoto(archivo)) })
    } catch (err) {
      toast(mensajeDeError(err), 'error')
    } finally {
      setProcesandoFoto(false)
    }
  }

  function cambioDeFoto(): CambioFoto | undefined {
    if (foto.tipo === 'nueva') return { tipo: 'poner', foto: foto.foto, miniatura: foto.miniatura }
    if (foto.tipo === 'ninguna' && inicial?.tiene_foto) return { tipo: 'quitar' }
    return undefined
  }

  function abrirSelectorFecha() {
    flushSync(() => setEligiendoFecha(true))
    const input = fechaRef.current
    if (!input) return
    try {
      input.showPicker()
    } catch {
      input.focus()
    }
  }

  async function guardar(e: FormEvent) {
    e.preventDefault()
    const monto = parsearMonto(montoTexto)
    const nuevos: Errores = {}
    if (!monto) nuevos.monto = 'Escribe un monto mayor que 0.'
    if (!medio) nuevos.medio = 'Elige de dónde salió el dinero.'
    if (esOtro && !nota.trim()) nuevos.nota = 'Explica en la nota de dónde salió el dinero.'
    if (fecha > hoy) nuevos.fecha = 'La fecha no puede ser futura.'
    setErrores(nuevos)
    if (!monto || Object.values(nuevos).some(Boolean)) {
      if (nuevos.monto) montoRef.current?.focus()
      return
    }
    if (!moneda) {
      toast('No hay monedas activas. Activa una en Ajustes.', 'error')
      return
    }

    setGuardando(true)
    // Antes de enviar: al guardar, Registrar vuelve a montar el formulario y lo lee.
    if (!inicial) guardarUltimoUsado({ moneda, medio })
    try {
      await enviar(
        {
          fecha,
          monto,
          moneda_codigo: moneda,
          medio_pago_id: esOtro ? null : medio,
          es_oficina: esOficina,
          nota: nota.trim(),
        },
        cambioDeFoto(),
      )
    } catch (err) {
      toast(mensajeDeError(err), 'error')
      setGuardando(false)
    }
  }

  return (
    <form className="pantalla-formulario" onSubmit={guardar} noValidate>
      <div className="tarjeta campos">
        <input
          ref={camaraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="visualmente-oculto"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void alElegirFoto(e)}
        />
        {foto.tipo === 'ninguna' ? (
          <button
            type="button"
            className="boton-foto"
            disabled={procesandoFoto}
            onClick={() => camaraRef.current?.click()}
          >
            <span className="icono-foto">
              <Camera size={22} aria-hidden />
            </span>
            <span className="texto-foto">
              {procesandoFoto ? 'Preparando la foto…' : 'Foto del comprobante'}
              <small>Opcional · abre la cámara</small>
            </span>
          </button>
        ) : (
          <FotoElegida
            blob={foto.tipo === 'nueva' ? foto.miniatura : (inicial?.miniatura ?? inicial?.foto)}
            procesando={procesandoFoto}
            onRetomar={() => camaraRef.current?.click()}
            onQuitar={() => setFoto({ tipo: 'ninguna' })}
          />
        )}

        <div className="campo">
          <label className="etiqueta" htmlFor="monto">
            Monto
          </label>
          <div className="fila-monto">
            <input
              id="monto"
              ref={montoRef}
              className="entrada entrada-monto"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="0,00"
              value={montoTexto}
              aria-invalid={!!errores.monto}
              aria-describedby={errores.monto ? 'monto-error' : undefined}
              onChange={(e) => {
                setMontoTexto(e.target.value)
                limpiarError('monto')
              }}
              onBlur={() => {
                const monto = parsearMonto(montoTexto)
                if (monto) setMontoTexto(formatearMonto(monto))
              }}
            />
            <Selector
              aria-label="Moneda"
              value={moneda}
              onChange={(e) => setMonedaElegida(e.target.value)}
            >
              {opcionesMoneda.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.simbolo}
                </option>
              ))}
            </Selector>
          </div>
          {errores.monto && (
            <p id="monto-error" className="error-campo">
              {errores.monto}
            </p>
          )}
        </div>

        <div className="campo">
          <label className="etiqueta" htmlFor="medio">
            ¿De dónde salió?
          </label>
          <Selector
            id="medio"
            value={medio}
            aria-invalid={!!errores.medio}
            onChange={(e) => {
              setMedioElegido(e.target.value)
              limpiarError('medio')
              limpiarError('nota')
            }}
          >
            {!medio && (
              <option value="" disabled>
                Elige una opción
              </option>
            )}
            {opcionesMedio.map((m) => (
              <option key={m.id} value={m.id}>
                {etiquetaMedio(m.nombre, m.ultimos4)}
                {m.activo ? '' : ' (inactiva)'}
              </option>
            ))}
            <option value={OTRO}>Otro (explicar en la nota)</option>
          </Selector>
          {errores.medio && <p className="error-campo">{errores.medio}</p>}
        </div>

        <div className="campo" role="group" aria-labelledby="oficina-etiqueta">
          <span className="etiqueta" id="oficina-etiqueta">
            ¿Es gasto de oficina?
          </span>
          <div className="dos-opciones">
            <button type="button" className="opcion" aria-pressed={esOficina} onClick={() => setEsOficina(true)}>
              <Briefcase size={20} aria-hidden />
              Sí, de oficina
            </button>
            <button type="button" className="opcion" aria-pressed={!esOficina} onClick={() => setEsOficina(false)}>
              <User size={20} aria-hidden />
              No, personal
            </button>
          </div>
        </div>

        <div className="campo">
          <label className="etiqueta" htmlFor="nota">
            Nota{' '}
            <span className="etiqueta-secundaria">{esOtro ? '(obligatoria)' : '(opcional)'}</span>
          </label>
          <textarea
            id="nota"
            className="entrada"
            rows={2}
            maxLength={MAX_NOTA}
            placeholder={esOtro ? '¿De dónde salió el dinero?' : 'Ej.: Taxi al aeropuerto'}
            value={nota}
            aria-invalid={!!errores.nota}
            onChange={(e) => {
              setNota(e.target.value)
              limpiarError('nota')
            }}
          />
          <div className="fila-nota">
            {errores.nota ? <p className="error-campo">{errores.nota}</p> : <span />}
            <span className="contador">
              {nota.length}/{MAX_NOTA}
            </span>
          </div>
        </div>

        <div className="campo">
          <div className="fila-fecha">
            <span className="fila-fecha-texto">
              <CalendarDays size={20} aria-hidden />
              {fechaConDia(fecha)}
              {!inicial && fecha === hoy && ` · ${hora}`}
            </span>
            {!eligiendoFecha && (
              <button type="button" className="enlace" onClick={abrirSelectorFecha}>
                Cambiar fecha
              </button>
            )}
          </div>
          {eligiendoFecha && (
            <input
              ref={fechaRef}
              type="date"
              className="entrada"
              aria-label="Fecha del gasto"
              max={hoy}
              value={fecha}
              onChange={(e) => {
                if (e.target.value) setFecha(e.target.value)
                limpiarError('fecha')
              }}
            />
          )}
          {errores.fecha && <p className="error-campo">{errores.fecha}</p>}
        </div>
      </div>

      {pie}
      {/* Fijo abajo: se puede guardar sin bajar hasta el final del formulario. */}
      <div className="barra-accion">
        <button type="submit" className="boton-principal" disabled={guardando}>
          {guardando ? 'Guardando…' : textoBoton}
        </button>
      </div>
    </form>
  )
}

function FotoElegida({
  blob,
  procesando,
  onRetomar,
  onQuitar,
}: {
  blob?: Blob
  procesando: boolean
  onRetomar: () => void
  onQuitar: () => void
}) {
  const src = useUrlDeBlob(blob)

  return (
    <div className="foto-elegida">
      {src ? (
        <img src={src} alt="Foto del comprobante" />
      ) : (
        <span className="foto-sin-vista" title="No se encontró la foto">
          <ImageOff size={24} aria-hidden />
        </span>
      )}
      <div className="foto-acciones">
        <span className="etiqueta">{procesando ? 'Preparando la foto…' : 'Foto del comprobante'}</span>
        <div className="botones-fila">
          <button type="button" className="boton-texto-icono" onClick={onRetomar} disabled={procesando}>
            <RefreshCw size={18} aria-hidden />
            Retomar
          </button>
          <button type="button" className="boton-texto-icono" onClick={onQuitar} disabled={procesando}>
            <X size={18} aria-hidden />
            Quitar
          </button>
        </div>
      </div>
    </div>
  )
}

/** Hora actual de Bolivia ("09:52"), actualizada cada 20 segundos. */
function useHora(): string {
  const [hora, setHora] = useState(horaActual)
  useEffect(() => {
    const id = window.setInterval(() => setHora(horaActual()), 20_000)
    return () => window.clearInterval(id)
  }, [])
  return hora
}

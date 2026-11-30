import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Circle,
  CircleCheck,
  CloudUpload,
  LoaderCircle,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Confirmar } from '../componentes/Confirmar'
import { Interruptor, Selector } from '../componentes/controles'
import { copiaAtrasada, textoEstadoCopia, useHacerCopia } from '../componentes/CopiaSeguridad'
import { useToast } from '../componentes/Toast'
import { abrirBD } from '../datos/bd'
import { ajustes, MONEDAS_COMUNES, useCatalogos } from '../datos/catalogos'
import { leerRespaldo, restaurarRespaldo, useEstadoCopia } from '../datos/respaldo'
import type { MedioPago, Moneda } from '../datos/tipos'
import { EnUso, mensajeDeError } from '../lib/errores'
import { cantidadGastos } from '../lib/formato'
import { volver } from '../lib/ruta'

const mensajeEnUso = (n: number) =>
  `Tiene ${cantidadGastos(n)}. No se puede eliminar: desactívala con el interruptor.`

/**
 * Ejecuta un cambio de Ajustes y recarga las listas. Si falla, muestra el error en un toast,
 * salvo que `alFallar` lo resuelva (devuelve true).
 */
function useAccion() {
  const { recargar } = useCatalogos()
  const toast = useToast()
  const [ocupado, setOcupado] = useState(false)

  async function ejecutar(
    accion: () => Promise<unknown>,
    exito?: string,
    alFallar?: (e: unknown) => boolean,
  ): Promise<boolean> {
    setOcupado(true)
    try {
      await accion()
      await recargar()
      if (exito) toast(exito)
      return true
    } catch (e) {
      if (!alFallar?.(e)) toast(mensajeDeError(e), 'error')
      await recargar()
      return false
    } finally {
      setOcupado(false)
    }
  }
  return { ocupado, ejecutar }
}

/** Si tiene gastos, muestra el aviso junto a la fila en vez de un toast. */
function avisoSiConflicto(mostrar: (texto: string) => void) {
  return (e: unknown) => {
    if (e instanceof EnUso) {
      mostrar(e.message)
      return true
    }
    return false
  }
}

export function Ajustes() {
  const { estado, error, recargar } = useCatalogos()
  return (
    <main className="pantalla">
      <header className="encabezado">
        <button type="button" className="boton-icono" aria-label="Volver" onClick={() => volver('#/gastos')}>
          <ArrowLeft size={24} />
        </button>
        <h1>Ajustes</h1>
      </header>

      {estado === 'cargando' && <p className="centrado">Cargando…</p>}
      {estado === 'error' && (
        <div className="centrado">
          <p>{error}</p>
          <button type="button" className="boton-secundario" onClick={() => void recargar()}>
            Reintentar
          </button>
        </div>
      )}
      {estado === 'listo' && (
        <>
          <h2 className="seccion-titulo">Copia de seguridad</h2>
          <SeccionCopia />
          <h2 className="seccion-titulo">Medios de pago</h2>
          <SeccionMedios />
          <h2 className="seccion-titulo">Monedas</h2>
          <SeccionMonedas />
          <p className="nota-pie">
            Solo se puede eliminar lo que todavía no tiene gastos. Si ya tiene gastos, desactívalo.
          </p>
        </>
      )}
    </main>
  )
}

// ---------------- Copia de seguridad ----------------

function SeccionCopia() {
  const toast = useToast()
  const estado = useEstadoCopia()
  const { hacer, ocupado, hoja } = useHacerCopia()
  const archivoRef = useRef<HTMLInputElement>(null)
  const [restaurar, setRestaurar] = useState<{ archivo: File; texto: string } | null>(null)
  const [restaurando, setRestaurando] = useState(false)

  async function alElegirArchivo(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    try {
      const { contenido } = await leerRespaldo(archivo)
      const actuales = await (await abrirBD()).count('gastos')
      const de = new Date(contenido.creado).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' })
      setRestaurar({
        archivo,
        texto:
          `La copia es del ${de} y tiene ${cantidadGastos(contenido.gastos.length)}. ` +
          `Reemplaza todo lo que hay ahora en este celular (${cantidadGastos(actuales)}). No se puede deshacer.`,
      })
    } catch (err) {
      toast(mensajeDeError(err), 'error')
    }
  }

  async function confirmarRestaurar() {
    if (!restaurar) return
    setRestaurando(true)
    try {
      const n = await restaurarRespaldo(restaurar.archivo)
      toast(`Copia restaurada: ${cantidadGastos(n)}`)
    } catch (err) {
      toast(mensajeDeError(err), 'error')
    } finally {
      setRestaurando(false)
      setRestaurar(null)
    }
  }

  return (
    <section className="tarjeta lista">
      <div className="copia-texto">
        <p>
          Tus gastos y fotos se guardan <strong>solo en este celular</strong>. Haz una copia seguido y
          guárdala fuera del teléfono (Drive, correo o WhatsApp). Si cambias o pierdes el celular, la
          restauras aquí.
        </p>
        {estado && (
          <p className={`estado-copia ${copiaAtrasada(estado) ? 'atrasada' : ''}`}>
            {textoEstadoCopia(estado)}
            {estado.ultima && ` (${new Date(estado.ultima).toLocaleDateString('es-BO')})`}
          </p>
        )}
      </div>
      <div className="copia-acciones">
        <button type="button" className="boton-principal" onClick={() => void hacer()} disabled={ocupado}>
          {ocupado ? <LoaderCircle size={20} className="girando" aria-hidden /> : <CloudUpload size={20} aria-hidden />}
          {ocupado ? 'Preparando la copia…' : 'Hacer copia de seguridad'}
        </button>
        <button type="button" className="boton-secundario" onClick={() => archivoRef.current?.click()}>
          <RotateCcw size={20} aria-hidden />
          Restaurar una copia
        </button>
        <input
          ref={archivoRef}
          type="file"
          accept=".zip,application/zip"
          className="visualmente-oculto"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void alElegirArchivo(e)}
        />
      </div>
      {hoja}
      {restaurar && (
        <Confirmar
          titulo="¿Restaurar esta copia?"
          texto={restaurar.texto}
          confirmar="Restaurar"
          ocupado={restaurando}
          onConfirmar={() => void confirmarRestaurar()}
          onCancelar={() => setRestaurar(null)}
        />
      )}
    </section>
  )
}

// ---------------- Medios de pago ----------------

function SeccionMedios() {
  const { medios } = useCatalogos()
  const { ocupado, ejecutar } = useAccion()
  const [editando, setEditando] = useState<string | null>(null)
  const [agregando, setAgregando] = useState(false)
  const [aviso, setAviso] = useState<{ id: string; texto: string } | null>(null)
  const [borrar, setBorrar] = useState<MedioPago | null>(null)

  function mover(indice: number, delta: -1 | 1) {
    const ids = medios.map((m) => m.id)
    ;[ids[indice], ids[indice + delta]] = [ids[indice + delta], ids[indice]]
    void ejecutar(() => ajustes.ordenarMedios(ids))
  }

  function pedirEliminar(medio: MedioPago) {
    if (medio.num_gastos > 0) setAviso({ id: medio.id, texto: mensajeEnUso(medio.num_gastos) })
    else setBorrar(medio)
  }

  function eliminar(medio: MedioPago) {
    setBorrar(null)
    // Si se registró un gasto mientras tanto, el servidor responde 409 con el mismo aviso.
    void ejecutar(
      () => ajustes.eliminarMedio(medio.id),
      'Medio de pago eliminado',
      avisoSiConflicto((texto) => setAviso({ id: medio.id, texto })),
    )
  }

  return (
    <section className="tarjeta lista">
      <ul className="lista-ajustes">
        {medios.map((m, i) => (
          <li key={m.id} className={m.activo ? '' : 'inactivo'}>
            {editando === m.id ? (
              <FormularioMedio
                inicial={m}
                textoBoton="Guardar"
                onCancelar={() => setEditando(null)}
                onGuardar={async (nombre, ultimos4) => {
                  const ok = await ejecutar(() => ajustes.editarMedio(m.id, { nombre, ultimos4 }), 'Cambios guardados')
                  if (ok) setEditando(null)
                }}
              />
            ) : (
              <>
                <div className="fila-ajuste">
                  <button type="button" className="fila-ajuste-principal" onClick={() => setEditando(m.id)}>
                    <span className="fila-ajuste-nombre">
                      <span>{m.nombre}</span>
                      <Pencil size={14} aria-hidden />
                      <span className="visualmente-oculto">(editar)</span>
                    </span>
                  </button>
                  <Interruptor
                    activo={m.activo}
                    etiqueta={`${m.nombre} activo`}
                    disabled={ocupado}
                    onCambiar={(activo) => void ejecutar(() => ajustes.editarMedio(m.id, { activo }))}
                  />
                </div>
                <div className="fila-ajuste">
                  <span className="fila-ajuste-detalle" style={{ flex: 1 }}>
                    {m.ultimos4 && `···${m.ultimos4} · `}
                    {cantidadGastos(m.num_gastos)}
                    {!m.activo && ' · inactivo'}
                  </span>
                  <div className="acciones-ajuste">
                    <button
                      type="button"
                      className="boton-icono"
                      aria-label={`Subir ${m.nombre}`}
                      disabled={i === 0 || ocupado}
                      onClick={() => mover(i, -1)}
                    >
                      <ArrowUp size={20} />
                    </button>
                    <button
                      type="button"
                      className="boton-icono"
                      aria-label={`Bajar ${m.nombre}`}
                      disabled={i === medios.length - 1 || ocupado}
                      onClick={() => mover(i, 1)}
                    >
                      <ArrowDown size={20} />
                    </button>
                    <button
                      type="button"
                      className="boton-icono"
                      aria-label={`Eliminar ${m.nombre}`}
                      disabled={ocupado}
                      onClick={() => pedirEliminar(m)}
                    >
                      <Trash2 size={20} />
                    </button>
                  </div>
                </div>
                {aviso?.id === m.id && <Aviso texto={aviso.texto} />}
              </>
            )}
          </li>
        ))}
      </ul>

      {agregando ? (
        <FormularioMedio
          textoBoton="Agregar"
          onCancelar={() => setAgregando(false)}
          onGuardar={async (nombre, ultimos4) => {
            const ok = await ejecutar(() => ajustes.crearMedio(nombre, ultimos4), 'Medio de pago agregado')
            if (ok) setAgregando(false)
          }}
        />
      ) : (
        <button type="button" className="boton-agregar" onClick={() => setAgregando(true)}>
          <Plus size={20} aria-hidden />
          Agregar medio de pago
        </button>
      )}

      {borrar && (
        <Confirmar
          titulo={`¿Eliminar «${borrar.nombre}»?`}
          texto="Todavía no tiene gastos. No se puede deshacer."
          confirmar="Eliminar"
          onConfirmar={() => void eliminar(borrar)}
          onCancelar={() => setBorrar(null)}
        />
      )}
    </section>
  )
}

function FormularioMedio({
  inicial,
  textoBoton,
  onGuardar,
  onCancelar,
}: {
  inicial?: MedioPago
  textoBoton: string
  onGuardar: (nombre: string, ultimos4: string | null) => Promise<void>
  onCancelar: () => void
}) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? '')
  const [ultimos4, setUltimos4] = useState(inicial?.ultimos4 ?? '')
  const [errores, setErrores] = useState<{ nombre?: string; ultimos4?: string }>({})
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const nuevos = {
      nombre: nombre.trim() ? undefined : 'Escribe un nombre.',
      ultimos4: ultimos4 === '' || /^\d{4}$/.test(ultimos4) ? undefined : 'Deben ser exactamente 4 números.',
    }
    setErrores(nuevos)
    if (nuevos.nombre || nuevos.ultimos4) return
    setEnviando(true)
    await onGuardar(nombre.trim(), ultimos4 || null)
    setEnviando(false)
  }

  return (
    <form className="formulario-en-linea" onSubmit={enviar} noValidate>
      <label className="campo">
        <span className="etiqueta">Nombre</span>
        <input
          className="entrada"
          maxLength={60}
          placeholder="Ej.: Visa BNB"
          value={nombre}
          aria-invalid={!!errores.nombre}
          autoFocus
          onChange={(e) => setNombre(e.target.value)}
        />
        {errores.nombre && <span className="error-campo">{errores.nombre}</span>}
      </label>
      <label className="campo">
        <span className="etiqueta">
          Últimos 4 dígitos <span className="etiqueta-secundaria">(opcional)</span>
        </span>
        <input
          className="entrada"
          inputMode="numeric"
          maxLength={4}
          placeholder="1234"
          value={ultimos4}
          aria-invalid={!!errores.ultimos4}
          onChange={(e) => setUltimos4(e.target.value.replace(/\D/g, ''))}
        />
        {errores.ultimos4 && <span className="error-campo">{errores.ultimos4}</span>}
      </label>
      <div className="botones-fila">
        <button type="button" className="boton-secundario" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className="boton-secundario boton-guardar" disabled={enviando}>
          {textoBoton}
        </button>
      </div>
    </form>
  )
}

// ---------------- Monedas ----------------

function SeccionMonedas() {
  const { monedas } = useCatalogos()
  const { ocupado, ejecutar } = useAccion()
  const [agregando, setAgregando] = useState(false)
  const [aviso, setAviso] = useState<{ codigo: string; texto: string } | null>(null)
  const [borrar, setBorrar] = useState<Moneda | null>(null)

  function pedirEliminar(moneda: Moneda) {
    if (moneda.por_defecto) setAviso({ codigo: moneda.codigo, texto: 'No se puede eliminar la moneda por defecto.' })
    else if (moneda.num_gastos > 0) setAviso({ codigo: moneda.codigo, texto: mensajeEnUso(moneda.num_gastos) })
    else setBorrar(moneda)
  }

  function eliminar(moneda: Moneda) {
    setBorrar(null)
    void ejecutar(
      () => ajustes.eliminarMoneda(moneda.codigo),
      'Moneda eliminada',
      avisoSiConflicto((texto) => setAviso({ codigo: moneda.codigo, texto })),
    )
  }

  return (
    <section className="tarjeta lista">
      <ul className="lista-ajustes">
        {monedas.map((m) => (
          <li key={m.codigo} className={m.activo ? '' : 'inactivo'}>
            <div className="fila-ajuste">
              <button
                type="button"
                className="fila-ajuste-principal"
                aria-pressed={m.por_defecto}
                disabled={ocupado}
                onClick={() => {
                  setAviso(null)
                  if (!m.por_defecto)
                    void ejecutar(() => ajustes.monedaPorDefecto(m.codigo), `${m.simbolo} es la moneda por defecto`)
                }}
              >
                <span className="fila-ajuste-nombre">
                  {m.por_defecto ? (
                    <CircleCheck size={22} color="var(--principal)" aria-hidden />
                  ) : (
                    <Circle size={22} color="var(--texto-3)" aria-hidden />
                  )}
                  <span className="simbolo-moneda">{m.simbolo}</span>
                  <span className="etiqueta-secundaria">{m.nombre}</span>
                </span>
                <span className="visualmente-oculto">
                  {m.por_defecto ? '(moneda por defecto)' : '(tocar para usarla por defecto)'}
                </span>
              </button>
              <Interruptor
                activo={m.activo}
                etiqueta={`${m.codigo} activa`}
                disabled={ocupado || m.por_defecto}
                onCambiar={(activo) => void ejecutar(() => ajustes.editarMoneda(m.codigo, { activo }))}
              />
            </div>
            <div className="fila-ajuste">
              <span className="fila-ajuste-detalle" style={{ flex: 1, paddingLeft: 30 }}>
                {m.codigo} · {cantidadGastos(m.num_gastos)}
                {m.por_defecto && (
                  <>
                    {' '}
                    <span className="insignia">Por defecto</span>
                  </>
                )}
                {!m.activo && ' · inactiva'}
              </span>
              <button
                type="button"
                className="boton-icono"
                aria-label={`Eliminar ${m.codigo}`}
                disabled={ocupado}
                onClick={() => pedirEliminar(m)}
              >
                <Trash2 size={20} />
              </button>
            </div>
            {aviso?.codigo === m.codigo && <Aviso texto={aviso.texto} />}
          </li>
        ))}
      </ul>

      {agregando ? (
        <FormularioMoneda
          existentes={monedas.map((m) => m.codigo)}
          onCancelar={() => setAgregando(false)}
          onGuardar={async (codigo, nombre) => {
            const ok = await ejecutar(() => ajustes.crearMoneda(codigo, nombre), 'Moneda agregada')
            if (ok) setAgregando(false)
          }}
        />
      ) : (
        <button type="button" className="boton-agregar" onClick={() => setAgregando(true)}>
          <Plus size={20} aria-hidden />
          Agregar moneda
        </button>
      )}

      {borrar && (
        <Confirmar
          titulo={`¿Eliminar ${borrar.codigo}?`}
          texto="Todavía no tiene gastos. No se puede deshacer."
          confirmar="Eliminar"
          onConfirmar={() => void eliminar(borrar)}
          onCancelar={() => setBorrar(null)}
        />
      )}
    </section>
  )
}

const OTRO_CODIGO = '__otro__'

function FormularioMoneda({
  existentes,
  onGuardar,
  onCancelar,
}: {
  existentes: string[]
  onGuardar: (codigo: string, nombre: string | null) => Promise<void>
  onCancelar: () => void
}) {
  const [eleccion, setEleccion] = useState('')
  const [codigo, setCodigo] = useState('')
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const disponibles = MONEDAS_COMUNES.filter((m) => !existentes.includes(m.codigo))
  const escribeOtro = eleccion === OTRO_CODIGO

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const final = escribeOtro ? codigo.trim().toUpperCase() : eleccion
    if (!final) return setError('Elige una moneda.')
    if (!/^[A-Z]{3}$/.test(final)) return setError('El código son 3 letras (ISO 4217), por ejemplo MXN.')
    if (existentes.includes(final)) return setError(`La moneda ${final} ya está en la lista.`)
    setEnviando(true)
    await onGuardar(final, escribeOtro && nombre.trim() ? nombre.trim() : null)
    setEnviando(false)
  }

  return (
    <form className="formulario-en-linea" onSubmit={enviar} noValidate>
      <label className="campo">
        <span className="etiqueta">Moneda</span>
        <Selector
          value={eleccion}
          onChange={(e) => {
            setEleccion(e.target.value)
            setError('')
          }}
        >
          <option value="" disabled>
            Elige una moneda
          </option>
          {disponibles.map((m) => (
            <option key={m.codigo} value={m.codigo}>
              {m.codigo} · {m.nombre}
            </option>
          ))}
          <option value={OTRO_CODIGO}>Otro código…</option>
        </Selector>
      </label>
      {escribeOtro && (
        <>
          <label className="campo">
            <span className="etiqueta">Código (3 letras)</span>
            <input
              className="entrada"
              maxLength={3}
              autoCapitalize="characters"
              autoCorrect="off"
              placeholder="MXN"
              value={codigo}
              autoFocus
              onChange={(e) => {
                setCodigo(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))
                setError('')
              }}
            />
          </label>
          <label className="campo">
            <span className="etiqueta">
              Nombre <span className="etiqueta-secundaria">(opcional)</span>
            </span>
            <input
              className="entrada"
              maxLength={60}
              placeholder="Peso mexicano"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </label>
        </>
      )}
      {error && <p className="error-campo">{error}</p>}
      <div className="botones-fila">
        <button type="button" className="boton-secundario" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className="boton-secundario boton-guardar" disabled={enviando}>
          Agregar
        </button>
      </div>
    </form>
  )
}

function Aviso({ texto }: { texto: string }) {
  return (
    <p className="aviso" role="alert" style={{ marginTop: 6 }}>
      <TriangleAlert size={18} aria-hidden />
      {texto}
    </p>
  )
}

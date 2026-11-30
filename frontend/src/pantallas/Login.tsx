import { ReceiptText } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, mensajeDeError } from '../api/cliente'

export function Login({ onEntrar }: { onEntrar: () => void }) {
  const [usuario, setUsuario] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    if (!usuario.trim() || !password) {
      setError('Escribe tu usuario y tu contraseña.')
      return
    }
    setEnviando(true)
    setError('')
    try {
      await api('/auth/login', { method: 'POST', body: { usuario: usuario.trim(), password } })
      onEntrar()
    } catch (err) {
      setError(mensajeDeError(err))
      setEnviando(false)
    }
  }

  return (
    <main className="login">
      <div className="login-marca">
        <div className="login-logo">
          <ReceiptText size={32} aria-hidden />
        </div>
        <h1>Mis gastos</h1>
      </div>
      <form className="tarjeta campo" onSubmit={entrar} noValidate style={{ gap: 16 }}>
        <label className="campo">
          <span className="etiqueta">Usuario</span>
          <input
            className="entrada"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
          />
        </label>
        <label className="campo">
          <span className="etiqueta">Contraseña</span>
          <input
            className="entrada"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="mensaje-error" role="alert">
            {error}
          </p>
        )}
        <button className="boton-principal" type="submit" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}

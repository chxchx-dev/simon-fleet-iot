'use client';
import { useEffect, useRef, useState } from 'react';
import { loginErrorMessage } from './sessionStore';

interface Props {
  onLogin(email: string, password: string): Promise<void>;
  notice: string;
}

export function LoginForm({ onLogin, notice }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => { emailRef.current?.focus(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onLogin(email, password);
    } catch (err) {
      setError(loginErrorMessage(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  const message = error || notice;
  return (
    <main className="login">
      <form onSubmit={submit} className="panel login__form" aria-labelledby="login-title" aria-describedby={message ? 'login-message' : undefined}>
        <small className="brand">SIMON / FLEET MONITOR</small>
        <h1 id="login-title">Control de flota</h1>
        <label htmlFor="email">Correo</label>
        <input ref={emailRef} id="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
        <label htmlFor="password">Contraseña</label>
        <input id="password" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e => setPassword(e.target.value)} />
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Iniciando…' : 'Iniciar sesión'}</button>
        <p id="login-message" className={error ? 'error' : 'notice'} role="alert">{message}</p>
        <p className="muted small">Usuarios de demostración: admin@demo.local (administrador) y operator@demo.local (operador). Contraseñas en el archivo de entorno local.</p>
      </form>
    </main>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, MapPin, Fuel, WifiOff } from 'lucide-react';
import { loginErrorMessage } from './sessionStore';
import { LoginArt } from './LoginArt';
import { BrandLogo } from '../brand/BrandLogo';

interface Props {
  onLogin(email: string, password: string): Promise<void>;
  notice: string;
}

const FEATURES = [
  { Icon: MapPin, text: 'Ubicación de cada vehículo en el mapa' },
  { Icon: Fuel, text: 'Aviso cuando la autonomía baja de 60 minutos' },
  { Icon: WifiOff, text: 'Sigue consultable sin conexión' },
];

export function LoginForm({ onLogin, notice }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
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
      <aside className="login__hero">
        <LoginArt />
        <div className="login__hero-body">
          <small className="login__hero-brand">SIMON / FLEET MONITOR</small>
          <p className="login__hero-title">Tu flota, siempre a la vista.</p>
          <ul className="login__features">
            {FEATURES.map(({ Icon, text }) => (
              <li key={text}><Icon size={18} aria-hidden="true" /> {text}</li>
            ))}
          </ul>
        </div>
      </aside>
      <section className="login__side">
        <form onSubmit={submit} className="login__form" aria-labelledby="login-title" aria-describedby={message ? 'login-message' : undefined}>
          <div className="login__head">
            <span className="login__badge"><BrandLogo size={64} /></span>
            <small className="brand">SIMON / FLEET</small>
            <h1 id="login-title">Control de flota</h1>
            <p className="muted login__lead">Inicia sesión para ver tu flota</p>
          </div>
          <label htmlFor="email">Correo</label>
          <input ref={emailRef} id="email" type="email" autoComplete="username" required maxLength={254} placeholder="nombre@empresa.com" value={email} onChange={e => setEmail(e.target.value)} />
          <label htmlFor="password">Contraseña</label>
          <div className="login__pw">
            <input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" required maxLength={256} value={password} onChange={e => setPassword(e.target.value)} />
            <button type="button" className="login__eye" onClick={() => setShowPw(v => !v)} aria-pressed={showPw} aria-label="Mostrar u ocultar" title="Mostrar u ocultar">
              {showPw ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
          <button type="submit" className="primary login__submit" disabled={busy}>{busy ? 'Iniciando…' : 'Iniciar sesión'}</button>
          <p id="login-message" className={error ? 'error' : 'notice'} role="alert">{message}</p>
        </form>
      </section>
    </main>
  );
}

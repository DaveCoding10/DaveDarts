import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth, useStore } from '../store/StoreContext'
import { Icon } from '../ui/Icon'

/** Nur Ziele innerhalb der App zulassen */
const safeTarget = (t: string | null) => (t && t.startsWith('/') && !t.startsWith('//') ? t : '/')

export function LoginPage() {
  const store = useStore()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const target = safeTarget(params.get('weiter'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await store.signIn(email.trim(), password)
      navigate(target)
    } catch {
      setError('Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page-narrow">
      <div>
        <p className="eyebrow">Veranstalter</p>
        <h1 className="page-title">Anmelden</h1>
        <p className="page-sub">Nur angemeldete Veranstalter können Turniere anlegen und Punkte eintragen. Alle anderen sehen die Spielstände live.</p>
      </div>

      {store.kind === 'local' ? (
        <div className="card">
          <p>Die App speichert gerade nur auf diesem Gerät. Dafür ist keine Anmeldung nötig.</p>
        </div>
      ) : user ? (
        <div className="card stack">
          <p>
            Du bist angemeldet als <strong>{user.email}</strong>.
          </p>
          <div className="row">
            <button type="button" className="btn btn-outline" onClick={() => store.signOut().then(() => navigate('/'))}>
              <Icon name="logout" />
              Abmelden
            </button>
          </div>
        </div>
      ) : (
        <form className="card stack" onSubmit={submit}>
          <label className="field">
            <span className="label">E-Mail</span>
            <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span className="label">Passwort</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Melde an …' : 'Anmelden'}
            </button>
          </div>
        </form>
      )}
    </main>
  )
}

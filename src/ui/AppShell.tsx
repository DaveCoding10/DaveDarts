import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../store/StoreContext'
import { Icon } from './Icon'
import { Logo } from './Logo'
import { SyncBadge } from './SyncBadge'

/** Kurzer Anzeigename aus der E-Mail-Adresse */
const shortName = (email: string) => email.split('@')[0]

export function AppShell() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  // „Turniere“ bleibt markiert, solange man sich in einem Turnier oder beim Anlegen befindet
  const inTournaments = pathname === '/' || pathname.startsWith('/turnier') || pathname === '/neu'

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <Logo />
          <nav className="mainnav" aria-label="Hauptmenü">
            <NavLink to="/" className={inTournaments ? 'active' : undefined} aria-current={inTournaments ? 'page' : undefined}>
              Turniere
            </NavLink>
            <NavLink to="/statistiken">Statistiken</NavLink>
            <NavLink to="/spieler">Spieler</NavLink>
          </nav>
        </div>
        <div className="topbar-right">
          <SyncBadge />
          {user ? (
            <Link to="/anmelden" className="login-btn is-user" title={`Angemeldet als ${user.email}`}>
              <Icon name="user" />
              <span className="login-label">{shortName(user.email)}</span>
            </Link>
          ) : (
            <Link to="/anmelden" className="login-btn">
              <Icon name="user" />
              <span className="login-label">Anmelden</span>
            </Link>
          )}
        </div>
      </header>
      <Outlet />
    </>
  )
}

import { Link } from 'react-router-dom'

/** Bildmarke: goldene Dartscheibe mit Pfeil */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="logo-mark">
      <circle cx="19" cy="21" r="17" fill="#13213f" stroke="#ffc629" strokeWidth="3" />
      <circle cx="19" cy="21" r="9.5" fill="none" stroke="#ffc629" strokeWidth="2" />
      <circle cx="19" cy="21" r="3.2" fill="#ffc629" />
      <path d="M19 21 L33 7" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M30.5 5 L38 2 L35 9.5 Z" fill="#ffffff" />
    </svg>
  )
}

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="DaveDarts – zur Turnierübersicht">
      <LogoMark />
      <span className="logo-word" aria-hidden="true">
        DAVE<span>DARTS</span>
      </span>
    </Link>
  )
}

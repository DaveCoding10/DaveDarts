import type { OverviewStatus } from '../lib/overview'
import { usePhotoOf } from './photoContext'
import { PhotoImg } from './photos'

/** Rundes Spielerfoto – ohne Foto ein Platzhalter (Kopf und Schultern). */
export function Avatar({ name, active = false, size = 22, overlap = false }: { name: string; active?: boolean; size?: number; overlap?: boolean }) {
  const src = usePhotoOf()(name)
  return (
    <span className={active ? 'avatar is-active' : 'avatar'} style={{ width: size, height: size, marginLeft: overlap ? -Math.round(size / 3) : undefined }} title={name}>
      {src ? (
        <PhotoImg src={src} className="avatar-img" />
      ) : (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="40" r="19" />
          <path d="M14 104 C14 74 30 64 50 64 C70 64 86 74 86 104 Z" />
        </svg>
      )}
    </span>
  )
}

/** Fotos aller Spieler eines Teilnehmers (Einzel: eins, Zweier-Team: zwei). */
export function Avatars({ players, active = null, size = 22 }: { players: string[]; active?: number | null; size?: number }) {
  return (
    <span className="avatars" aria-hidden="true">
      {players.map((p, i) => (
        <Avatar key={i} name={p} active={active === i} size={size} overlap={i > 0} />
      ))}
    </span>
  )
}

const STATUS_LABEL: Record<OverviewStatus, string> = {
  live: 'Live',
  planned: 'In Vorbereitung',
  open: 'Nicht beendet',
  done: 'Beendet',
}

export function StatusPill({ status }: { status: OverviewStatus }) {
  return (
    <span className={`pill pill-${status}`}>
      {status === 'live' && <span className="pill-dot" aria-hidden="true" />}
      {STATUS_LABEL[status]}
    </span>
  )
}

export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total ? Math.round((100 * done) / total) : 0
  return (
    <div className="progress">
      <div className="progress-text">
        <span>{label}</span>
        <strong>
          {done} von {total} Spielen
        </strong>
      </div>
      <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

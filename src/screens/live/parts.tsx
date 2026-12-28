import type { CSSProperties } from 'react'
import { usePhotoOf } from '../../ui/photoContext'
import { PhotoImg } from '../../ui/photos'

/** Hochkant-Foto mit Namen (Platzhalter, wenn es noch kein Foto gibt) */
export function LivePhoto({ name, active = false, badge = false }: { name: string; active?: boolean; badge?: boolean }) {
  const src = usePhotoOf()(name)
  return (
    <div className={active ? 'lvp is-active' : 'lvp'}>
      <div className={src ? 'lvp-frame has-photo' : 'lvp-frame'}>
        {src ? (
          <PhotoImg src={src} />
        ) : (
          <svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
            <circle cx="50" cy="44" r="21" />
            <path d="M10 120 C10 88 28 72 50 72 C72 72 90 88 90 120 Z" />
          </svg>
        )}
        {badge && <span className="lvp-badge">Am Wurf</span>}
      </div>
      <span className="lvp-name">{name}</span>
    </div>
  )
}

/** Runde Gesichter nebeneinander; size in Einheiten der Live-Übersicht */
export function LiveAvatars({ players, size }: { players: string[]; size?: number }) {
  const photoOf = usePhotoOf()
  return (
    <span className="lv-avs" aria-hidden="true" style={size ? ({ '--av': size } as CSSProperties) : undefined}>
      {players.map((p, i) => {
        const src = photoOf(p)
        return (
          <span key={i} className="lv-av" title={p}>
            {src ? (
              <PhotoImg src={src} className="avatar-img" />
            ) : (
              <svg viewBox="0 0 100 100">
                <circle cx="50" cy="40" r="19" />
                <path d="M14 104 C14 74 30 64 50 64 C70 64 86 74 86 104 Z" />
              </svg>
            )}
          </span>
        )
      })}
    </span>
  )
}

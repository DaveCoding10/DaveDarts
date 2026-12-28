import { Icon } from '../../ui/Icon'
import { PhotoImg } from '../../ui/photos'

// ---------------------------------------------------------------------------
// Bausteine

export function PotBadge({ pot }: { pot: number }) {
  if (pot !== 1 && pot !== 2) return null
  return (
    <span className={`pl-pot pl-pot-${pot}`} title={pot === 1 ? 'Lostopf 1 (stärker)' : 'Lostopf 2 (schwächer)'}>
      T{pot}
    </span>
  )
}

export function TitleBadge({ n }: { n: number }) {
  if (!n) return null
  return (
    <span className="pl-title-badge" title={n === 1 ? 'Turniersieg' : `${n} Turniersiege`}>
      <Icon name="trophy" size={13} />
      {n > 1 && n}
    </span>
  )
}

/** Großes Foto oder Platzhalter „Foto fehlt“ */
export function BigPhoto({ src, label = 'Foto fehlt' }: { src?: string; label?: string }) {
  return src ? (
    <span className="pl-photo">
      <PhotoImg src={src} />
    </span>
  ) : (
    <span className="pl-photo is-missing">
      <Icon name="cam" size={30} strokeWidth={1.8} />
      <span>{label}</span>
    </span>
  )
}

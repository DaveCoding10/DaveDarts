import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from '../../ui/Icon'
import { PhotoImg } from '../../ui/photos'

// ---------------------------------------------------------------------------
// Fenster

const openDialogs: object[] = []

export function Dialog({
  title,
  sub,
  onClose,
  children,
  className = '',
  labelId,
}: {
  title: ReactNode
  sub?: ReactNode
  onClose: () => void
  children: ReactNode
  className?: string
  labelId: string
}) {
  const ref = useRef<HTMLElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus], input:not([type=file]), button:not(.dlg-close)')
    ;(first ?? ref.current)?.focus()
    // Nur das oberste Fenster reagiert auf Escape (z. B. Zuschneiden über dem Profil)
    const token = {}
    openDialogs.push(token)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openDialogs[openDialogs.length - 1] === token) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      openDialogs.splice(openDialogs.indexOf(token), 1)
      before?.focus?.()
    }
  }, [])
  return (
    <div className="dlg-back">
      <section ref={ref} className={`dlg ${className}`} role="dialog" aria-modal="true" aria-labelledby={labelId} tabIndex={-1}>
        <header className="dlg-head">
          <div className="dlg-titles">
            <h2 id={labelId} className="dlg-title">
              {title}
            </h2>
            {sub && <p className="dlg-sub">{sub}</p>}
          </div>
          <button type="button" className="dlg-close" aria-label="Schließen" onClick={onClose}>
            <Icon name="close" size={18} strokeWidth={2.5} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}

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

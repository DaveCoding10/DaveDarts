import { useEffect, useState } from 'react'
import { syncShow } from '../lib/sync'
import { useSync } from '../store/StoreContext'
import { Icon } from './Icon'

/**
 * Kleine Anzeige, wenn das Internet weg ist oder Änderungen noch warten.
 * Mit Firebase bleiben Würfe ohne Netz auf dem Gerät gespeichert und werden nachgeschickt.
 */
export function SyncBadge({ long = false }: { long?: boolean }) {
  const s = useSync()
  const [now, setNow] = useState(() => Date.now())
  // Nur ticken, solange etwas wartet oder die Entwarnung noch steht
  const watch = s.live && (s.pending > 0 || (s.settledAt !== null && now - s.settledAt < 4000))
  useEffect(() => {
    if (!watch) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [watch])
  const show = syncShow(s, now)
  if (!show) return null
  return (
    <span className={`sync-badge is-${show.tone}`} role="status" title={show.long}>
      <Icon name={show.tone === 'done' ? 'check' : show.tone === 'off' ? 'warn' : 'clock'} size={14} strokeWidth={2.5} />
      {long ? (
        <>
          <span className="sync-text sync-long">{show.long}</span>
          <span className="sync-text sync-short">{show.short}</span>
        </>
      ) : (
        <span className="sync-text">{show.short}</span>
      )}
    </span>
  )
}

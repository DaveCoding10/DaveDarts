import { useEffect, useRef, useState } from 'react'

/**
 * Meldet den Service Worker an (nur in der fertigen App) und bietet an,
 * eine neue Version zu laden. Ohne Klick läuft die aktuelle Version weiter –
 * so wird kein Spiel mitten in der Eingabe neu geladen.
 */
export function UpdateBanner() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  const updating = useRef(false)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let reg: ServiceWorkerRegistration | undefined
    const offer = (sw: ServiceWorker | null) => {
      if (sw && navigator.serviceWorker.controller) setWaiting(sw)
    }
    navigator.serviceWorker
      .register('./sw.js')
      .then((r) => {
        reg = r
        offer(r.waiting)
        r.addEventListener('updatefound', () => {
          const sw = r.installing
          sw?.addEventListener('statechange', () => sw.state === 'installed' && offer(sw))
        })
      })
      .catch((e) => console.warn('Service Worker:', e))
    // Wer die App länger offen hat (z. B. auf dem iPad), bekommt Updates beim Zurückkehren mit
    const onVisible = () => {
      if (document.visibilityState === 'visible') reg?.update().catch(() => {})
    }
    const onController = () => {
      if (updating.current) window.location.reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    navigator.serviceWorker.addEventListener('controllerchange', onController)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      navigator.serviceWorker.removeEventListener('controllerchange', onController)
    }
  }, [])

  if (!waiting) return null
  return (
    <div className="update-banner" role="status">
      <span>Eine neue Version der App ist da.</span>
      <button
        type="button"
        className="btn btn-small btn-primary"
        onClick={() => {
          updating.current = true
          waiting.postMessage('update')
        }}
      >
        Jetzt aktualisieren
      </button>
    </div>
  )
}

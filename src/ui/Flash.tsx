import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * Kurze Meldung, die eine andere Seite beim Weiterleiten mitgibt
 * (navigate(…, { state: { toast } }), z. B. „… ist gelöscht.“) – verschwindet nach ein paar Sekunden.
 */
export function Flash() {
  const location = useLocation()
  const navigate = useNavigate()
  const msg = (location.state as { toast?: string } | null)?.toast ?? ''
  const path = location.pathname + location.search
  useEffect(() => {
    if (!msg) return
    const timer = setTimeout(() => navigate(path, { replace: true, state: null }), 3200)
    return () => clearTimeout(timer)
  }, [msg, path, navigate])
  if (!msg) return null
  return (
    <div className="app-toast" role="status">
      {msg}
    </div>
  )
}

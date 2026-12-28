import { useEffect } from 'react'

/** Hält den Bildschirm an, solange `on` gilt (z. B. am Board oder als TV-Anzeige). */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const l = await navigator.wakeLock.request('screen')
        if (stopped) l.release().catch(() => {})
        else lock = l
      } catch {
        // z. B. Energiesparmodus – dann eben nicht
      }
    }
    acquire()
    // Nach dem Zurückkehren in die App gibt das System die Sperre frei – neu anfordern
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {})
    }
  }, [on])
}

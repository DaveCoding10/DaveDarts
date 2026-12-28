import { useEffect, useMemo, useRef, useState } from 'react'
import { buildRoster } from '../../lib/players'
import { usePlayers, useTournaments } from '../../store/StoreContext'

/** Spielerliste aus gespeicherten Spielern und allen aus früheren Turnieren. */
export function useRoster() {
  const { players, error } = usePlayers()
  const tournaments = useTournaments()
  const roster = useMemo(() => (players && tournaments ? buildRoster(players, tournaments) : undefined), [players, tournaments])
  return { roster, error }
}

/** Hinweis, wenn Firebase die Spielerliste (noch) nicht erlaubt. */
export function rosterProblem(error: string): string {
  if (!error) return ''
  return /permission/i.test(error)
    ? 'Firebase lässt die Spielerliste noch nicht zu: In den Firestore-Regeln fehlt der Abschnitt für „players“ (steht in firestore.rules im Projekt). Bis dahin siehst du nur die Spieler aus den Turnieren, Fotos lassen sich nicht speichern.'
    : `Die Spielerliste konnte nicht geladen werden: ${error}`
}

export const errorText = (e: unknown) => {
  const msg = e instanceof Error ? e.message : String(e)
  return /permission/i.test(msg) ? 'Keine Berechtigung – bist du angemeldet, und steht „players“ in den Firestore-Regeln?' : msg
}

// ---------------------------------------------------------------------------
// Bild wählen oder mit der Kamera des Geräts aufnehmen

/**
 * Unsichtbares Dateifeld. open(true) öffnet auf iPad/Handy direkt die Kamera,
 * open(false) die Fotos bzw. Dateien.
 */
export function useFilePick(onFile: (f: File) => void) {
  const ref = useRef<HTMLInputElement>(null)
  const cb = useRef(onFile)
  useEffect(() => {
    cb.current = onFile
  })
  const input = (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) cb.current(f)
      }}
    />
  )
  const open = (camera: boolean) => {
    const el = ref.current
    if (!el) return
    if (camera) el.setAttribute('capture', 'environment')
    else el.removeAttribute('capture')
    el.click()
  }
  return { input, open }
}

export function useToast(): [string, (msg: string) => void] {
  const [msg, setMsg] = useState('')
  const timer = useRef<number>(0)
  const show = (m: string) => {
    window.clearTimeout(timer.current)
    setMsg(m)
    timer.current = window.setTimeout(() => setMsg(''), 3200)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return [msg, show]
}

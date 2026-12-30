import { useCallback, useEffect, useRef, useState } from 'react'
import { playTone, type ToneKind } from './tones'

/** Ton an/aus – pro Gerät gespeichert */
const KEY = 'davedarts:ton'

type AudioCtor = typeof AudioContext

function audioCtor(): AudioCtor | undefined {
  if (typeof window === 'undefined') return undefined
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext
}

/** Am Fernseher, Laptop und Tablet standardmäßig an – auf dem Handy der Zuschauer aus */
function readOn(): boolean {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'an') return true
    if (v === 'aus') return false
  } catch {
    // privater Modus o. Ä.
  }
  return !window.matchMedia?.('(max-width: 760px)').matches
}

function saveOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'an' : 'aus')
  } catch {
    // dann eben nur für diesmal
  }
}

export interface LiveSound {
  /** Web Audio gibt es in diesem Browser */
  supported: boolean
  /** Ton ist auf diesem Gerät eingeschaltet */
  on: boolean
  /** Der Browser spielt Ton ab – das geht erst nach einem Klick, Tipp oder Tastendruck */
  ready: boolean
  /** Aus einem Klick heraus: Ton freischalten und kurz zur Probe abspielen */
  enable: () => void
  toggle: () => void
  play: (kind: ToneKind) => void
}

/**
 * Töne für die Live-Übersicht. Browser spielen Ton erst ab, wenn jemand auf der Seite
 * geklickt, getippt oder eine Taste gedrückt hat – danach geht es von allein.
 */
export function useLiveSound(): LiveSound {
  const supported = !!audioCtor()
  const [on, setOn] = useState(readOn)
  const [ready, setReady] = useState(false)
  const ctxRef = useRef<AudioContext | null>(null)
  const onRef = useRef(on)
  useEffect(() => {
    onRef.current = on
  })

  /** Kontext anlegen bzw. fortsetzen; then läuft, sobald der Ton wirklich spielt */
  const unlock = useCallback((then?: (ctx: AudioContext) => void) => {
    const Ctor = audioCtor()
    if (!Ctor) return
    let ctx = ctxRef.current
    if (!ctx || ctx.state === 'closed') {
      const fresh = new Ctor()
      fresh.onstatechange = () => setReady(fresh.state === 'running')
      ctxRef.current = ctx = fresh
    }
    const c = ctx
    c.resume()
      .then(() => {
        setReady(c.state === 'running')
        if (c.state === 'running') then?.(c)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    // Jeder Klick oder Tastendruck schaltet den Ton frei (z. B. „Vollbild“ am Fernseher).
    // Die Ton-Knöpfe selbst (data-sound) machen das in ihrem Klick – sonst wäre der Hinweis schon weg, bevor der Klick ankommt
    const onGesture = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-sound]')) return
      if (onRef.current && ctxRef.current?.state !== 'running') unlock()
    }
    window.addEventListener('pointerdown', onGesture, true)
    window.addEventListener('keydown', onGesture, true)
    // Kommt man aus der App hierher (schon geklickt), darf der Ton gleich starten
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive
    if (onRef.current && active) unlock()
    return () => {
      window.removeEventListener('pointerdown', onGesture, true)
      window.removeEventListener('keydown', onGesture, true)
      ctxRef.current?.close().catch(() => {})
      ctxRef.current = null
    }
  }, [unlock])

  const play = useCallback(
    (kind: ToneKind) => {
      const c = ctxRef.current
      if (!onRef.current || !c) return
      if (c.state === 'running') {
        playTone(c, kind)
        return
      }
      // Pausiert (z. B. iPad nach dem Sperren): kurz versuchen – ein verspäteter Ton wäre schlimmer als keiner
      const asked = performance.now()
      unlock((ctx) => {
        if (performance.now() - asked < 400) playTone(ctx, kind)
      })
    },
    [unlock],
  )

  const enable = useCallback(() => {
    onRef.current = true
    setOn(true)
    saveOn(true)
    unlock((ctx) => playTone(ctx, 't100'))
  }, [unlock])

  const toggle = useCallback(() => {
    if (!onRef.current) {
      enable()
      return
    }
    onRef.current = false
    setOn(false)
    saveOn(false)
  }, [enable])

  return { supported, on, ready, enable, toggle, play }
}

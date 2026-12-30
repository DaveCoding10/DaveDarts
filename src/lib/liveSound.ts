import { useCallback, useEffect, useRef, useState } from 'react'
import { clipsFor, GAME_ON_CLIPS, loadClip, loadedClip, playClips, preloadClips, type Clip } from './ansager'
import { callFor, GAME_ON, pickVoice, type CallPart } from './caller'
import type { LiveEvent } from './live'
import { playTone, toneFor, type ToneKind } from './tones'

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

const synth = (): SpeechSynthesis | undefined => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : undefined)

/** Stimmen, die schon einmal versagt haben (z. B. Online-Stimme ohne Netz) */
const broken = new Set<string>()

function findVoice(): SpeechSynthesisVoice | null {
  try {
    return pickVoice((synth()?.getVoices() ?? []).filter((v) => !broken.has(v.name)))
  } catch {
    return null
  }
}

/** Spricht die Ansage; eine noch laufende wird abgebrochen – die neue Einblendung ist schon da */
function say(parts: CallPart[], voice: SpeechSynthesisVoice, onFail?: () => void) {
  const s = synth()
  if (!s) return
  if (s.speaking || s.pending) s.cancel()
  // Chrome bleibt manchmal „pausiert“ hängen
  s.resume()
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p.text)
    u.voice = voice
    u.lang = voice.lang
    u.rate = p.rate
    u.pitch = p.pitch
    u.volume = 1
    // Abgebrochen durch die nächste Ansage ist kein Fehler
    if (i === 0 && onFail)
      u.onerror = (e) => {
        if (e.error !== 'interrupted' && e.error !== 'canceled') onFail()
      }
    s.speak(u)
  })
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
  /** Wer ansagt: die eigenen Aufnahmen; fehlen sie, die Browser-Stimme bzw. Töne */
  voice: string
  /** Aus einem Klick heraus: Ton freischalten und kurz zur Probe abspielen („Game on!“) */
  enable: () => void
  toggle: () => void
  /** Ansage bzw. Ton zu einer Einblendung (nur Aufnahmen ab 100) */
  announce: (e: LiveEvent) => void
}

/**
 * Ansager und Töne für die Live-Übersicht. Browser spielen Ton erst ab, wenn jemand auf der Seite
 * geklickt, getippt oder eine Taste gedrückt hat – danach geht es von allein.
 * Der Fernseher spielt die fertigen Ansagen (public/ansager); fehlt eine (z. B. kein Netz),
 * spricht die Browser-Stimme, und ohne englische Stimme kommt ein Ton.
 */
export function useLiveSound(): LiveSound {
  const supported = !!audioCtor()
  const [on, setOn] = useState(readOn)
  const [ready, setReady] = useState(false)
  const ctxRef = useRef<AudioContext | null>(null)
  const [voice, setVoice] = useState(findVoice)
  const voiceRef = useRef(voice)
  const primed = useRef(false)
  const stopRef = useRef<(() => void) | null>(null)
  const onRef = useRef(on)
  useEffect(() => {
    onRef.current = on
    voiceRef.current = voice
  })

  // Die Stimmen lädt der Browser erst nach und nach
  useEffect(() => {
    const s = synth()
    if (!s) return
    const update = () => setVoice(findVoice())
    s.addEventListener('voiceschanged', update)
    const timer = setTimeout(update, 1500)
    return () => {
      s.removeEventListener('voiceschanged', update)
      clearTimeout(timer)
      s.cancel()
    }
  }, [])

  /** iPad/iPhone: die Sprachausgabe muss einmal direkt aus einem Klick heraus starten */
  const prime = useCallback(() => {
    const s = synth()
    if (!s || primed.current) return
    primed.current = true
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    s.speak(u)
  }, [])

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
      if (onRef.current && ctxRef.current?.state !== 'running') {
        unlock()
        prime()
      }
    }
    window.addEventListener('pointerdown', onGesture, true)
    window.addEventListener('keydown', onGesture, true)
    // Kommt man aus der App hierher (schon geklickt), darf der Ton gleich starten
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive
    if (onRef.current && active) unlock()
    return () => {
      window.removeEventListener('pointerdown', onGesture, true)
      window.removeEventListener('keydown', onGesture, true)
      stopRef.current = null
      ctxRef.current?.close().catch(() => {})
      ctxRef.current = null
    }
  }, [unlock, prime])

  // Sobald Ton erlaubt ist: alle Ansagen im Hintergrund laden (zusammen etwa 1,6 MB, danach im Speicher der App)
  useEffect(() => {
    const c = ctxRef.current
    if (!ready || !on || !c) return
    let alive = true
    preloadClips(c, () => alive && ctxRef.current === c)
    return () => {
      alive = false
    }
  }, [ready, on])

  /** Spielt die Aufnahmen; ist eine noch nicht geladen, wird sie geholt – kommt sie zu spät, lieber nichts. Fehlt sie: fallback */
  const playOr = useCallback((ctx: AudioContext, clips: Clip[], fallback: () => void) => {
    const start = (bufs: AudioBuffer[]) => {
      stopRef.current?.()
      synth()?.cancel()
      stopRef.current = playClips(ctx, clips, bufs)
    }
    const have = clips.map(loadedClip)
    if (have.every((b) => b)) {
      start(have as AudioBuffer[])
      return
    }
    const asked = performance.now()
    Promise.all(clips.map((c) => loadClip(ctx, c))).then((bufs) => {
      if (!onRef.current || ctx.state !== 'running') return
      if (!bufs.every((b) => b)) fallback()
      else if (performance.now() - asked < 1500) start(bufs as AudioBuffer[])
    })
  }, [])

  /** Stimme, wenn es eine gibt, sonst der Ton */
  const sound = useCallback((ctx: AudioContext, parts: CallPart[] | null, kind: ToneKind | null) => {
    const v = voiceRef.current
    if (parts && v)
      say(parts, v, () => {
        // Stimme geht nicht (z. B. kein Netz): diesmal der Ton, beim nächsten Mal eine andere Stimme
        broken.add(v.name)
        setVoice(findVoice())
        if (kind && ctx.state === 'running') playTone(ctx, kind)
      })
    else if (kind) playTone(ctx, kind)
  }, [])

  const announce = useCallback(
    (e: LiveEvent) => {
      const c = ctxRef.current
      if (!onRef.current || !c) return
      const clips = clipsFor(e)
      const parts = callFor(e)
      const kind = toneFor(e)
      if (!clips && !parts && !kind) return
      const go = (ctx: AudioContext) => (clips ? playOr(ctx, clips, () => sound(ctx, parts, kind)) : sound(ctx, parts, kind))
      if (c.state === 'running') {
        go(c)
        return
      }
      // Pausiert (z. B. iPad nach dem Sperren): kurz versuchen – ein verspäteter Ton wäre schlimmer als keiner
      const asked = performance.now()
      unlock((ctx) => {
        if (performance.now() - asked < 400) go(ctx)
      })
    },
    [unlock, sound, playOr],
  )

  const enable = useCallback(() => {
    onRef.current = true
    setOn(true)
    saveOn(true)
    // iPad: die Sprachausgabe für den Notfall gleich im Klick freischalten
    prime()
    unlock((ctx) =>
      playOr(ctx, GAME_ON_CLIPS, () => {
        const v = voiceRef.current
        if (v) say(GAME_ON, v)
        else playTone(ctx, 't100')
      }),
    )
  }, [unlock, prime, playOr])

  const toggle = useCallback(() => {
    if (!onRef.current) {
      enable()
      return
    }
    onRef.current = false
    setOn(false)
    saveOn(false)
    stopRef.current?.()
    stopRef.current = null
    synth()?.cancel()
  }, [enable])

  return { supported, on, ready, voice: 'eigene Stimme', enable, toggle, announce }
}

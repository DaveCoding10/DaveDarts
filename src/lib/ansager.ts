import ENDS from './ansager.json'
import type { LiveEvent } from './live'

// ---------------------------------------------------------------------------
// Fertige Ansagen in public/ansager/ (erzeugt mit tools/ansager): 100 … 180, „Game shot!“, „Game on!“.
// Tiefe Stimme, gedehnte Vokale, kräftig abgemischt – auf jedem Gerät gleich und ohne Sprachausgabe

export type Clip = string

const SPEECH_END: Record<string, number> = ENDS

/** Welche Aufnahmen zu einer Einblendung gehören – null: dazu gibt es keine */
export function clipsFor(e: LiveEvent): Clip[] | null {
  const n = Number(e.big)
  if (e.kind === '180') return ['180']
  if (e.kind === 'score' && n >= 100 && n < 180) return [String(n)]
  if (e.kind === 'finish' && n >= 100 && n <= 170) return [String(n), 'game-shot']
  return null
}

/** Probe beim Einschalten */
export const GAME_ON_CLIPS: Clip[] = ['game-on']

/** Einsatz jeder Aufnahme (s): die nächste beginnt, wo die Stimme der vorigen endet – der Hall läuft darunter aus */
export function clipStarts(clips: Clip[]): number[] {
  let t = 0
  return clips.map((c) => {
    const at = t
    t += SPEECH_END[c] ?? 2
    return at
  })
}

/** Alle Aufnahmen, die es gibt – 180 und die Probe zuerst, damit sie am schnellsten da sind */
export const ALL_CLIPS: Clip[] = ['180', 'game-on', 'game-shot', ...Array.from({ length: 80 }, (_, i) => String(100 + i))]

const url = (c: Clip) => `${import.meta.env.BASE_URL}ansager/${c}.mp3`

const buffers = new Map<Clip, AudioBuffer>()
const pending = new Map<Clip, Promise<AudioBuffer | null>>()

export const loadedClip = (c: Clip) => buffers.get(c)

/** Lädt eine Aufnahme (einmal) – null, wenn sie nicht zu bekommen ist (z. B. kein Netz) */
export function loadClip(ctx: BaseAudioContext, c: Clip): Promise<AudioBuffer | null> {
  const have = buffers.get(c)
  if (have) return Promise.resolve(have)
  let p = pending.get(c)
  if (!p) {
    p = fetch(url(c))
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.arrayBuffer()
      })
      .then((data) => ctx.decodeAudioData(data))
      .then((buf) => {
        buffers.set(c, buf)
        return buf
      })
      .catch(() => null)
      .finally(() => pending.delete(c))
    pending.set(c, p)
  }
  return p
}

/** Lädt alle Aufnahmen im Hintergrund, eine nach der anderen; hört auf, wenn alive() nein sagt oder eine fehlt */
export async function preloadClips(ctx: BaseAudioContext, alive: () => boolean): Promise<boolean> {
  for (const c of ALL_CLIPS) {
    if (!alive()) return false
    if (!(await loadClip(ctx, c))) return false
  }
  return true
}

/** Spielt die Aufnahmen nacheinander ab; die Rückgabe bricht sie mit kurzem Ausblenden ab */
export function playClips(ctx: BaseAudioContext, clips: Clip[], bufs: AudioBuffer[], dest: AudioNode = ctx.destination): () => void {
  const gain = ctx.createGain()
  gain.gain.value = 0.95
  gain.connect(dest)
  const t0 = ctx.currentTime + 0.02
  const starts = clipStarts(clips)
  const sources = bufs.map((b, i) => {
    const s = ctx.createBufferSource()
    s.buffer = b
    s.connect(gain)
    s.start(t0 + starts[i])
    return s
  })
  return () => {
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(0, now + 0.08)
    for (const s of sources) {
      try {
        s.stop(now + 0.1)
      } catch {
        // schon zu Ende
      }
    }
  }
}

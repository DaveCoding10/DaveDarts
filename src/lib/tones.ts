import type { LiveEvent } from './live'

// ---------------------------------------------------------------------------
// Töne für den Fernseher: werden im Browser erzeugt (Web Audio) – keine Dateien, kein Internet nötig

/** t100 = Aufnahme ab 100 · t140 = ab 140 · t180 = 180 (lang) · leg = Leg gecheckt · finish = High Finish (Checkout ab 100) */
export type ToneKind = 't100' | 't140' | 't180' | 'leg' | 'finish'

/** Welcher Ton zu einer Einblendung gehört – Aufnahmen ab 100 und jedes gecheckte Leg klingen */
export function toneFor(e: LiveEvent): ToneKind | null {
  if (e.kind === '180') return 't180'
  if (e.kind === 'finish') return 'finish'
  if (e.kind === 'checkout') return 'leg'
  if (e.kind === 'score') return Number(e.big) >= 140 ? 't140' : 't100'
  return null
}

/** Ungefähre Länge jedes Tons in Sekunden */
export const TONE_SECONDS: Record<ToneKind, number> = { t100: 1.3, t140: 1.8, t180: 4.5, leg: 1.6, finish: 1.9 }

/** MIDI-Notennummer → Frequenz (69 = A4 = 440 Hz) */
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Glocke: Grundton mit zwei Obertönen, schnell an, langsam aus */
function bell(ctx: BaseAudioContext, out: AudioNode, midi: number, t: number, dur: number, level: number) {
  const f = hz(midi)
  for (const [mult, amp, len] of [
    [1, 1, 1],
    [2, 0.3, 0.55],
    [3, 0.1, 0.3],
  ]) {
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.value = f * mult
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(level * amp, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * len)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + dur * len + 0.05)
  }
}

/** Blechbläser: zwei leicht verstimmte Sägezähne durch einen sich öffnenden Tiefpass */
function brass(ctx: BaseAudioContext, out: AudioNode, midi: number, t: number, dur: number, level: number, vibrato = false) {
  const f = hz(midi)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 0.8
  filter.frequency.setValueAtTime(f * 1.2, t)
  filter.frequency.linearRampToValueAtTime(f * 5, t + 0.05)
  filter.frequency.exponentialRampToValueAtTime(f * 2.5, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(level, t + 0.025)
  g.gain.linearRampToValueAtTime(level * 0.85, t + Math.max(0.06, dur - 0.15))
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  filter.connect(g).connect(out)
  let lfo: OscillatorNode | null = null
  let depth: GainNode | null = null
  if (vibrato) {
    lfo = ctx.createOscillator()
    lfo.frequency.value = 5.5
    depth = ctx.createGain()
    depth.gain.setValueAtTime(0, t)
    depth.gain.linearRampToValueAtTime(f * 0.006, t + 0.4)
    lfo.connect(depth)
    lfo.start(t)
    lfo.stop(t + dur + 0.05)
  }
  for (const detune of [-7, 7]) {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = f
    o.detune.value = detune
    if (depth) depth.connect(o.frequency)
    o.connect(filter)
    o.start(t)
    o.stop(t + dur + 0.05)
  }
}

/** Tiefer Schlag (wie eine Pauke) */
function boom(ctx: BaseAudioContext, out: AudioNode, t: number, level: number) {
  const o = ctx.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(130, t)
  o.frequency.exponentialRampToValueAtTime(42, t + 0.3)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(level, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + 0.6)
}

/** Becken: helles Rauschen, das anschwillt und ausklingt */
function cymbal(ctx: BaseAudioContext, out: AudioNode, t: number, dur: number, level: number) {
  const len = Math.ceil(ctx.sampleRate * dur)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  // fester Zufall, damit der Ton jedes Mal gleich klingt
  let seed = 12345
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    data[i] = seed / 0x3fffffff - 1
  }
  const src = ctx.createBufferSource()
  src.buffer = buf
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 5500
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(level, t + 0.04)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(hp).connect(g).connect(out)
  src.start(t)
  src.stop(t + dur)
}

/**
 * Spielt einen Ton ab (oder plant ihn in einem OfflineAudioContext).
 * at: Startzeit im Kontext, Standard: sofort
 */
export function playTone(ctx: BaseAudioContext, kind: ToneKind, at = ctx.currentTime + 0.03, dest: AudioNode = ctx.destination) {
  // Etwas Kompression, damit Akkorde nicht übersteuern und der Fernseher gleichmäßig laut bleibt
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.knee.value = 8
  comp.ratio.value = 4
  comp.attack.value = 0.003
  comp.release.value = 0.25
  const master = ctx.createGain()
  master.gain.value = 0.8
  master.connect(comp).connect(dest)
  const t = at
  if (kind === 't100') {
    // „Ding-Ding“: Quinte aufwärts
    bell(ctx, master, 79, t, 0.9, 0.42)
    bell(ctx, master, 84, t + 0.13, 1.15, 0.42)
  } else if (kind === 't140') {
    // Glockenspiel: C-Dur aufwärts, oben ein Zweiklang
    for (const [i, m] of [72, 76, 79].entries()) bell(ctx, master, m, t + i * 0.085, 0.8, 0.34)
    bell(ctx, master, 84, t + 0.26, 1.5, 0.36)
    bell(ctx, master, 88, t + 0.26, 1.5, 0.22)
    brass(ctx, master, 60, t + 0.26, 0.7, 0.08)
  } else if (kind === 't180') {
    // Lange Glocken-Feier (gut 4 s, passt in die Einblendung): „Ding-Ding-Ding-DONG“ mit Pauke,
    // dann ein Lauf nach oben, ein Jackpot-Trillern und ein großer Schlussakkord, der lange ausklingt
    for (const d of [0, 0.17, 0.34]) bell(ctx, master, 84, t + d, 0.35, 0.34)
    const dong = t + 0.55
    for (const [m, lv] of [[72, 0.3], [79, 0.26], [84, 0.26], [88, 0.2], [60, 0.2]]) bell(ctx, master, m, dong, 1.6, lv)
    boom(ctx, master, dong, 0.5)
    cymbal(ctx, master, dong, 1.2, 0.08)
    const run = t + 1.25
    for (const [i, m] of [72, 76, 79, 84, 88, 91, 96].entries()) bell(ctx, master, m, run + i * 0.07, 0.6, 0.24)
    const trill = t + 1.85
    for (let i = 0; i < 8; i++) bell(ctx, master, i % 2 ? 91 : 88, trill + i * 0.065, 0.28, 0.22)
    const end = t + 2.45
    for (const [m, lv] of [[96, 0.16], [91, 0.2], [88, 0.22], [84, 0.26], [72, 0.22], [60, 0.18]]) bell(ctx, master, m, end, 2.0, lv)
    boom(ctx, master, end, 0.5)
    cymbal(ctx, master, end, 2.0, 0.09)
  } else if (kind === 'leg') {
    // Leg gecheckt: Glocken „Ding-Dang-Dong“ abwärts (wie ein Hallen-Gong), der letzte klingt lange aus
    bell(ctx, master, 88, t, 0.8, 0.36)
    bell(ctx, master, 84, t + 0.15, 0.8, 0.36)
    bell(ctx, master, 79, t + 0.3, 1.3, 0.38)
    bell(ctx, master, 72, t + 0.3, 1.3, 0.2)
  } else {
    // High Finish: schnelle Läufe nach oben, dann ein warmer Schlussakkord
    for (const [i, m] of [72, 76, 79, 84, 88].entries()) bell(ctx, master, m, t + i * 0.065, 0.7, 0.3)
    const end = t + 0.36
    for (const m of [60, 67, 72, 76]) brass(ctx, master, m, end, 1.2, 0.09, true)
    bell(ctx, master, 91, end, 1.3, 0.18)
    cymbal(ctx, master, end, 1.1, 0.08)
  }
  return TONE_SECONDS[kind]
}

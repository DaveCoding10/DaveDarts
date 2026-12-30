import { callerText, type LiveEvent } from './live'

// ---------------------------------------------------------------------------
// Ersatz-Ansager, falls die fertigen Aufnahmen (ansager.ts) fehlen: ruft Aufnahmen ab 100
// mit der Sprachausgabe des Browsers aus („One hundred … and forty!“) – tief und langsam

/** Ein Stück Ansage: wird als eigene Äußerung gesprochen, dazwischen eine kurze Pause */
export interface CallPart {
  text: string
  /** 1 = normal, kleiner = langsamer und gedehnter */
  rate: number
  /** 1 = normal */
  pitch: number
}

/** Erst ruhig „One hundred“, dann gedehnt der Rest – bei 180 am längsten */
function scoreParts(n: number): CallPart[] {
  const text = callerText(n).replace(/!$/, '')
  const big = n === 180
  if (n <= 100) return [{ text: 'One hundred!', rate: 0.5, pitch: 0.72 }]
  const rest = text.replace(/^One hundred /, '')
  return [
    { text: 'One hundred', rate: big ? 0.56 : 0.62, pitch: 0.7 },
    { text: `${rest}!`, rate: big ? 0.36 : 0.45, pitch: big ? 0.84 : 0.76 },
  ]
}

/** Was der Ansager zu einer Einblendung sagt – nur Aufnahmen ab 100, sonst nichts */
export function callFor(e: LiveEvent): CallPart[] | null {
  const n = Number(e.big)
  if (e.kind === '180') return scoreParts(180)
  if (e.kind === 'score' && n >= 100) return scoreParts(n)
  if (e.kind === 'finish' && n >= 100) return [...scoreParts(n), { text: 'Game shot!', rate: 0.65, pitch: 0.72 }]
  return null
}

/** Probe beim Einschalten */
export const GAME_ON: CallPart[] = [{ text: 'Game on!', rate: 0.6, pitch: 0.72 }]

/** Britische Männerstimmen klingen am ehesten nach Darts – in dieser Reihenfolge, wenn vorhanden */
const PREFERRED = ['Google UK English Male', 'Daniel', 'Arthur', 'Microsoft Ryan', 'Microsoft George', 'Microsoft Thomas', 'Oliver', 'Malcolm', 'Google UK English Female', 'Microsoft Guy', 'Microsoft David', 'Alex', 'Google US English']

/** Die beste englische Stimme – null, wenn es keine gibt (dann bleiben die Töne) */
export function pickVoice<V extends { name: string; lang: string }>(voices: readonly V[]): V | null {
  const english = voices.filter((v) => /^en([-_]|$)/i.test(v.lang))
  for (const want of PREFERRED) {
    const hit = english.find((v) => v.name.startsWith(want))
    if (hit) return hit
  }
  return english.find((v) => /^en[-_]GB/i.test(v.lang)) ?? english[0] ?? null
}

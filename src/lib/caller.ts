import { callerText, type LiveEvent } from './live'

// ---------------------------------------------------------------------------
// Ansager für den Fernseher: ruft Aufnahmen ab 100 aus wie ein Darts-Caller
// („One hundred … and forty!“) – mit der Sprachausgabe des Browsers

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
  if (n <= 100) return [{ text: 'One hundred!', rate: 0.62, pitch: 0.95 }]
  const rest = text.replace(/^One hundred /, '')
  return [
    { text: 'One hundred', rate: big ? 0.68 : 0.74, pitch: 0.92 },
    { text: `${rest}!`, rate: big ? 0.48 : 0.58, pitch: big ? 1.08 : 1 },
  ]
}

/** Was der Ansager zu einer Einblendung sagt – nur Aufnahmen ab 100, sonst nichts */
export function callFor(e: LiveEvent): CallPart[] | null {
  const n = Number(e.big)
  if (e.kind === '180') return scoreParts(180)
  if (e.kind === 'score' && n >= 100) return scoreParts(n)
  if (e.kind === 'finish' && n >= 100) return [...scoreParts(n), { text: 'Game shot!', rate: 0.8, pitch: 0.95 }]
  return null
}

/** Probe beim Einschalten */
export const GAME_ON: CallPart[] = [{ text: 'Game on!', rate: 0.75, pitch: 0.95 }]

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

import { checkoutRoute, dartLabel, dartValue, type Dart } from '../domain/darts'
import { checkVisitScore, shouldAskDoubleDarts, type MatchView } from '../domain/match'
import { addMatch, average, doubleRate, emptyLine, firstNine } from '../domain/stats'
import type { ResolvedMatch, TournamentView } from '../domain/tournament'
import type { ID, OutMode, Side, Tournament, Visit } from '../domain/types'

/** Häufige Aufnahmen zum direkten Antippen */
export const QUICK = [26, 41, 45, 60, 81, 85, 95, 100, 121, 140, 160, 180]

/** Eine Aufnahme ohne Seite und Spieler – die ergänzt der Spielbildschirm. */
export type VisitData = Omit<Visit, 's' | 'p'>

/** Was nach dem Eintippen einer ganzen Aufnahme passiert */
export type Entry =
  | { kind: 'error'; error: string }
  | { kind: 'commit'; visit: VisitData }
  /** Leg gecheckt: nach Dart-Nummer (ab minDarts) und, außer bei Straight Out, nach Darts aufs Doppel fragen */
  | { kind: 'checkout'; thrown: number; minDarts: number; askDoubles: boolean }
  /** Kein Checkout, aber ein Doppel war möglich: nach Darts aufs Doppel fragen */
  | { kind: 'doubles'; thrown: number; bust: boolean }

export function enterScore(rem: number, thrown: number, out: OutMode): Entry {
  const check = checkVisitScore(rem, thrown, out)
  if (!check.ok) return { kind: 'error', error: check.error }
  if (check.checkout) {
    if (out === 'straight' && check.minDarts >= 3) return { kind: 'commit', visit: { pts: thrown, th: thrown, d: 3, dd: 0, c: true } }
    return { kind: 'checkout', thrown, minDarts: check.minDarts, askDoubles: out !== 'straight' }
  }
  if (shouldAskDoubleDarts(rem, thrown, out, check.bust)) return { kind: 'doubles', thrown, bust: check.bust }
  return { kind: 'commit', visit: { pts: check.bust ? 0 : thrown, th: thrown, d: 3, dd: 0, b: check.bust || undefined } }
}

export const checkoutVisit = (thrown: number, darts: number, dd: number): VisitData => ({ pts: thrown, th: thrown, d: darts, dd, c: true })

export const doublesVisit = (thrown: number, bust: boolean, dd: number): VisitData => ({
  pts: bust ? 0 : thrown,
  th: thrown,
  d: 3,
  dd,
  b: bust || undefined,
})

/** Finish-Weg als Beschriftung (z. B. ["T20", "T19", "D12"]), oder null wenn nicht checkbar */
export function finishLabels(rem: number, out: OutMode, opened = true, dartsLeft = 3): string[] | null {
  if (!opened || dartsLeft < 1 || rem < 1 || rem > 170) return null
  const route = checkoutRoute(rem, out, dartsLeft)
  return route ? route.map(dartLabel) : null
}

/** Reihenfolge der Würfe im ersten Leg, z. B. Anna, Emil, Ben, Fritz */
export function throwSequence(orders: [ID[], ID[]], startSide: Side): ID[] {
  const n = Math.max(orders[0].length, orders[1].length, 1)
  const out: ID[] = []
  for (let k = 0; k < 2 * n; k++) {
    const side = ((startSide + k) % 2) as Side
    const list = orders[side]
    if (list.length) out.push(list[Math.floor(k / 2) % list.length])
  }
  return out
}

/** Schnitt einer Seite über das ganze Spiel */
export function sideAverage(view: MatchView, side: Side): number {
  let pts = 0
  let darts = 0
  for (const leg of view.legs)
    for (const v of leg.visits)
      if (v.s === side) {
        pts += v.pts
        darts += v.d
      }
  return darts ? (pts / darts) * 3 : 0
}

/** Geworfene Darts einer Seite im laufenden Leg */
export function legDarts(view: MatchView, side: Side): number {
  return (view.current?.visits ?? []).filter((v) => v.s === side).reduce((n, v) => n + v.d, 0)
}

export interface SideStats {
  avg: number
  first9: number
  t180: number
  t100: number
  highFinish: number
  doubleRate: number | null
}

/** Vergleich am Spielende */
export function sideStats(view: MatchView, side: Side): SideStats {
  const line = emptyLine(String(side), '')
  addMatch(line, view, side, null, false)
  return {
    avg: average(line),
    first9: firstNine(line),
    t180: line.t180,
    t100: line.t100 + line.t140,
    highFinish: line.highFinish,
    doubleRate: line.doubleDarts ? doubleRate(line) : null,
  }
}

export interface LegStory {
  index: number
  /** Satz und Leg im Satz, ab 1 – nur bei Spielen mit Sätzen */
  set: number | null
  winner: Side
  /** Wer gecheckt hat */
  player: ID
  finish: number
  /** Darts der Siegerseite in diesem Leg */
  darts: number
  /** Am Darts-Limit entschieden (finish = 0): Bull-Wurf (alte Spiele: weniger Rest) */
  limit?: 'rest' | 'bull'
}

/** Wer welches Leg gewonnen hat */
export function legStories(view: MatchView): LegStory[] {
  const out: LegStory[] = []
  for (const leg of view.legs) {
    if (leg.winner === null) continue
    const last = leg.visits[leg.visits.length - 1]
    const lastOfWinner = [...leg.visits].reverse().find((v) => v.s === leg.winner && !v.bull) ?? last
    out.push({
      index: leg.index,
      set: view.withSets ? leg.set + 1 : null,
      winner: leg.winner,
      player: leg.limit ? lastOfWinner.p : last.p,
      finish: leg.limit ? 0 : last.pts,
      darts: leg.visits.filter((v) => v.s === leg.winner).reduce((n, v) => n + v.d, 0),
      ...(leg.limit ? { limit: leg.bull ? ('bull' as const) : ('rest' as const) } : {}),
    })
  }
  return out
}

/** Überschrift eines Spiels, z. B. „Gruppe A · Spieltag 2“, „Spieltag 3“ oder „Halbfinale 1“ */
export function matchTitle(t: Tournament, m: ResolvedMatch): string {
  const p = m.plan
  if (p.stage === 'group') {
    const g = t.groups.find((x) => x.id === p.groupId)
    return `${g?.name ?? 'Gruppe'} · Spieltag ${p.round + 1}`
  }
  if (p.stage === 'league') return `Spieltag ${p.round + 1}`
  return p.label
}

/** Spiel, in das der Sieger dieses Spiels einzieht (K.O.), oder null */
export function winnerGoesTo(tv: TournamentView, mid: ID): ResolvedMatch | null {
  return tv.matches.find((x) => [x.plan.a, x.plan.b].some((src) => src.kind === 'winner' && src.matchId === mid)) ?? null
}

/** Summe der Einzeldarts */
export const dartsTotal = (darts: Dart[]) => darts.reduce((n, d) => n + dartValue(d), 0)

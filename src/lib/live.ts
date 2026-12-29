import { dartLabel, type Dart } from '../domain/darts'
import { koRoundName, type ResolvedMatch, type TournamentView } from '../domain/tournament'
import type { ID, Visit } from '../domain/types'
import { sideInfo } from './overview'
import { matchResult, slotName } from './schedule'

/** Was die Live-Übersicht von einem Spiel zuletzt gesehen hat */
export interface Seen {
  visits: number
  finished: boolean
}

export type Snapshot = Record<ID, Seen>

/** Einblendung auf dem Fernseher: 180, 100+, Checkout, hohes Finish oder Spielende */
export interface LiveEvent {
  id: string
  /** score = Aufnahme ab 100 (ohne 180), checkout = Finish unter 100, finish = Finish ab 100 */
  kind: '180' | 'score' | 'checkout' | 'finish' | 'match'
  /** große Zahl links, z. B. „180“, „121“ oder „2:1“ */
  big: string
  title: string
  sub: string
}

/** Ab diesem Checkout heißt es „High Finish“ */
export const HIGH_FINISH = 100
/** Ab dieser Aufnahme gibt es eine Einblendung */
export const HIGH_SCORE = 100

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty']

/** Wie der Caller es ruft: 140 → „One hundred and forty!“ (100 bis 180) */
export function callerText(n: number): string {
  const rest = n - 100
  if (rest <= 0) return 'One hundred!'
  const words = rest < 10 ? ONES[rest] : rest < 20 ? TEENS[rest - 10] : TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${ONES[rest % 10]}` : '')
  return `One hundred and ${words}!`
}

/** Darts eines Checkouts, z. B. „T20 · T19 · D12“ */
const route = (v: Visit) => (v.ds?.length ? v.ds.map((d) => dartLabel(d as Dart)).join(' · ') : '')

const allVisits = (m: ResolvedMatch): Visit[] => (m.view ? m.view.legs.flatMap((l) => l.visits) : [])

const join = (...parts: string[]) => parts.filter(Boolean).join(' · ')

export function snapshot(tv: TournamentView): Snapshot {
  const out: Snapshot = {}
  for (const m of tv.matches) if (m.view) out[m.plan.id] = { visits: allVisits(m).length, finished: m.view.finished }
  return out
}

/**
 * Neue Einblendungen seit dem letzten Stand. Spiele, die vorher noch nicht
 * bekannt waren, lösen nichts aus – sonst käme beim Öffnen der Seite alles auf einmal.
 * Wird eine Aufnahme zurückgenommen, wird die Zahl einfach kleiner.
 */
export function newEvents(before: Snapshot, tv: TournamentView): LiveEvent[] {
  const names = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
  const events: LiveEvent[] = []
  for (const m of tv.matches) {
    const prev = before[m.plan.id]
    if (!prev || !m.view) continue
    const board = m.state?.board
    const where = board && tv.boards.count > 1 ? `Board ${board}` : ''
    const visits = allVisits(m)
    for (let i = prev.visits; i < visits.length; i++) {
      const v = visits[i]
      if (v.bull || v.b) continue
      const who = names[v.p] ?? '?'
      const id = `${m.plan.id}:${i}`
      if (v.c) {
        const high = v.pts >= HIGH_FINISH
        const darts = route(v)
        events.push({ id: `${id}:co`, kind: high ? 'finish' : 'checkout', big: String(v.pts), title: high ? 'High Finish' : 'Checkout', sub: join(`${who} checkt ${v.pts}${darts ? ` mit ${darts}` : ''}`, where) })
      } else if (v.pts === 180) events.push({ id: `${id}:180`, kind: '180', big: '180', title: 'One hundred and eighty!', sub: join(who, where) })
      else if (v.pts >= HIGH_SCORE) events.push({ id: `${id}:s`, kind: 'score', big: String(v.pts), title: callerText(v.pts), sub: join(who, where) })
    }
    const w = m.view.winner
    if (m.view.finished && !prev.finished && w !== null) {
      const win = sideInfo(tv.t, w === 0 ? m.a : m.b)
      const lose = sideInfo(tv.t, w === 0 ? m.b : m.a)
      const res = matchResult(m)
      events.push({
        id: `${m.plan.id}:won`,
        kind: 'match',
        big: res ? `${res[w]}:${res[1 - w]}` : '',
        title: `${win.name} ${win.players.length > 1 ? 'gewinnen' : 'gewinnt'}`,
        sub: join(`gegen ${lose.name}`, where),
      })
    }
  }
  return events
}

/** Wie lange eine Einblendung steht (ms) */
export function eventMs(e: LiveEvent, waiting = 0): number {
  if (e.kind === 'match') return 7000
  if (e.kind === '180' || e.kind === 'finish') return 5000
  // 100+ und kleine Checkouts: kürzer, und noch kürzer, wenn sich viel staut
  return waiting > 2 ? 2500 : 3500
}

const minor = (e: LiveEvent) => e.kind === 'score' || e.kind === 'checkout'

/**
 * Warteschlange kürzen: die erste (gerade sichtbare) bleibt, danach fallen zuerst
 * die ältesten 100+ und kleinen Checkouts weg – 180er, High Finishes und Spielenden bleiben.
 */
export function trimQueue<T extends LiveEvent>(q: T[], max = 6): T[] {
  const out = [...q]
  while (out.length > max) {
    const i = out.findIndex((e, k) => k > 0 && minor(e))
    out.splice(i > 0 ? i : 1, 1)
  }
  return out
}

/** Das zuletzt beendete Spiel auf einem Board */
export function lastOnBoard(tv: TournamentView, board: number): ResolvedMatch | null {
  let last: ResolvedMatch | null = null
  for (const m of tv.matches) {
    if (m.status !== 'done' || m.state?.board !== board) continue
    if (!last || (m.state.updatedAt ?? 0) > (last.state?.updatedAt ?? 0)) last = m
  }
  return last
}

/** „Gina & Hans 2:0 Emil & Fritz“ */
export function resultLine(tv: TournamentView, m: ResolvedMatch): string {
  const res = matchResult(m)
  const a = slotName(tv, m.a, m.plan.a)
  const b = slotName(tv, m.b, m.plan.b)
  return res ? `${a} ${res[0]}:${res[1]} ${b}` : `${a} – ${b}`
}

export interface KoBlock {
  key: string
  title: string
  current: boolean
  matches: ResolvedMatch[]
}

/**
 * Welche K.O.-Runden die Live-Übersicht zeigt: die laufende Runde und alle
 * danach (Spiel um Platz 3 vor dem Finale) – und die Runde davor mit ihren
 * Ergebnissen, solange es nicht zu viele Spiele werden.
 */
export function koBlocks(tv: TournamentView, maxMatches = 12): KoBlock[] {
  const ko = tv.matches.filter((m) => m.plan.stage === 'ko')
  if (!ko.length) return []
  const rounds = Math.max(...ko.map((m) => m.plan.round)) + 1
  const byRound = Array.from({ length: rounds }, (_, r) => ko.filter((m) => m.plan.round === r).sort((a, b) => a.plan.index - b.plan.index))
  const open = ko.filter((m) => m.status !== 'done' && m.status !== 'bye')
  const current = open.length ? Math.min(...open.map((m) => m.plan.round)) : rounds - 1
  const third = tv.matches.find((m) => m.plan.stage === 'third')
  const count = (from: number) => byRound.slice(from).reduce((n, ms) => n + ms.length, 0) + (third ? 1 : 0)
  const from = current > 0 && count(current - 1) <= maxMatches ? current - 1 : current
  const blocks: KoBlock[] = []
  for (let r = from; r < rounds; r++) {
    if (r === rounds - 1 && third) blocks.push({ key: 'third', title: 'Spiel um Platz 3', current: third.status === 'live' || (r === current && third.status !== 'done'), matches: [third] })
    blocks.push({ key: `r${r}`, title: koRoundName(byRound[r].length), current: r === current && open.length > 0, matches: byRound[r] })
  }
  return blocks
}

/** Läuft gerade die K.O.-Runde (oder ist das Turnier eins ohne Gruppen)? */
export function inKoPhase(tv: TournamentView): boolean {
  const ko = tv.matches.filter((m) => m.plan.stage === 'ko' || m.plan.stage === 'third')
  if (!ko.length) return false
  if (tv.t.settings.format === 'ko') return true
  const groups = tv.matches.filter((m) => m.plan.stage === 'group')
  return groups.every((m) => m.status === 'done' || m.status === 'bye')
}

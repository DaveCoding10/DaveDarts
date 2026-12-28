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

/** Einblendung auf dem Fernseher: 180, hohes Finish oder Spielende */
export interface LiveEvent {
  id: string
  kind: '180' | 'finish' | 'match'
  /** große Zahl links, z. B. „180“, „121“ oder „2:1“ */
  big: string
  title: string
  sub: string
}

/** Ab diesem Checkout gibt es eine Einblendung */
export const HIGH_FINISH = 100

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
      const who = names[v.p] ?? '?'
      if (v.pts === 180) events.push({ id: `${m.plan.id}:${i}:180`, kind: '180', big: '180', title: 'One hundred and eighty!', sub: join(who, where) })
      else if (v.c && v.pts >= HIGH_FINISH)
        events.push({ id: `${m.plan.id}:${i}:co`, kind: 'finish', big: String(v.pts), title: 'High Finish', sub: join(`${who} checkt ${v.pts}`, where) })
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

import { boardCount } from '../domain/boards'
import { participantMap, type ResolvedMatch, type TournamentView } from '../domain/tournament'
import type { ID, Side, Tournament } from '../domain/types'
import { slotName } from './schedule'

/**
 * Status eines Turniers in der Übersicht:
 * live    – läuft (ein Spiel ist im Gange oder es wurde heute/künftig schon gespielt)
 * planned – angelegt, aber noch kein Spiel begonnen (Datum heute oder später)
 * open    – nicht beendet und das Datum ist vorbei
 * done    – beendet
 */
export type OverviewStatus = 'live' | 'planned' | 'open' | 'done'

export interface SideInfo {
  name: string
  players: string[]
}

export interface LiveMatch {
  id: ID
  board: number | null
  /** z. B. „Gruppe A“ oder „Halbfinale“ */
  label: string
  /** z. B. „Leg 3“ */
  leg: string
  sides: [SideInfo, SideInfo]
  legs: [number, number]
  rest: [number, number]
  /** Seite am Wurf */
  turn: Side | null
  /** Index des Spielers am Wurf innerhalb seiner Seite (Zweier-Teams) */
  thrower: number | null
}

export interface Overview {
  id: ID
  name: string
  date: string
  status: OverviewStatus
  /** z. B. „Gruppenphase · Spieltag 2“ */
  phase: string
  done: number
  total: number
  mode: 'single' | 'team'
  /** „Einzel“ oder „Zweier-Turnier“ */
  modeLabel: string
  /** z. B. „12 Teams“ */
  sizeLabel: string
  boards: number
  live: LiveMatch[]
  winner: SideInfo | null
  /** Tage bis zum Turnier (negativ = vorbei) */
  daysUntil: number
}

const DAY = 24 * 60 * 60 * 1000
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY)

export function daysBetween(fromIso: string, toIso: string): number {
  const d = dayNumber(toIso) - dayNumber(fromIso)
  return Number.isFinite(d) ? d : 0
}

/** Phase eines Spiels, z. B. „Gruppenphase · Spieltag 2 von 3“ oder „Halbfinale“ */
export function stageLabel(m: ResolvedMatch, t?: Tournament): string {
  const p = m.plan
  const days = t ? Math.max(...t.plan.filter((x) => x.stage === p.stage).map((x) => x.round)) + 1 : 0
  const of = days > 1 ? ` von ${days}` : ''
  if (p.stage === 'group') return `Gruppenphase · Spieltag ${p.round + 1}${of}`
  if (p.stage === 'league') return `Spieltag ${p.round + 1}${of}`
  if (p.stage === 'third') return 'Spiel um Platz 3'
  return p.label.replace(/\s+\d+$/, '')
}

export function sideInfo(t: Tournament, id: ID | null | undefined): SideInfo {
  const part = id ? participantMap(t)[id] : undefined
  if (!part) return { name: '–', players: [] }
  const names = Object.fromEntries(t.players.map((p) => [p.id, p.name]))
  return { name: part.name, players: part.playerIds.map((pid) => names[pid] ?? '?') }
}

/** Spielstand eines Spiels für Einblendungen (Board-Karten, Live-Spielstände) */
export function liveMatch(tv: TournamentView, m: ResolvedMatch): LiveMatch {
  const { t } = tv
  const v = m.view
  const sides: [SideInfo, SideInfo] = [sideInfo(t, m.a), sideInfo(t, m.b)]
  const group = m.plan.groupId ? t.groups.find((g) => g.id === m.plan.groupId) : undefined
  const label = m.plan.stage === 'group' && group ? group.name : stageLabel(m)
  if (!v) return { id: m.plan.id, board: tv.boards.boardOf[m.plan.id] ?? null, label, leg: '', sides, legs: [0, 0], rest: [0, 0], turn: null, thrower: null }
  const cur = v.current
  const leg = !cur ? '' : v.withSets ? `Satz ${cur.set + 1} · Leg ${cur.legInSet + 1}` : `Leg ${cur.index + 1}`
  let thrower: number | null = null
  if (v.turn !== null && v.currentPlayer) {
    const pid = v.turn === 0 ? m.a : m.b
    const part = pid ? participantMap(t)[pid] : undefined
    const i = part ? part.playerIds.indexOf(v.currentPlayer) : -1
    thrower = i >= 0 ? i : null
  }
  return {
    id: m.plan.id,
    board: tv.boards.boardOf[m.plan.id] ?? null,
    label,
    leg,
    sides,
    legs: v.withSets ? v.legsWonInSet : v.legsWonTotal,
    rest: v.remaining,
    turn: v.turn,
    thrower,
  }
}

/** Fasst ein Turnier für die Turnierübersicht zusammen. */
export function summarize(tv: TournamentView, today: string): Overview {
  const { t } = tv
  const live = tv.matches
    .filter((m) => m.status === 'live')
    .map((m) => liveMatch(tv, m))
    .sort((a, b) => (a.board ?? 99) - (b.board ?? 99))
  const daysUntil = daysBetween(today, t.date)

  let status: OverviewStatus
  if (tv.finished) status = 'done'
  else if (live.length > 0) status = 'live'
  else if (daysUntil < 0) status = 'open'
  else status = tv.done > 0 ? 'live' : 'planned'

  let phase: string
  if (status === 'done') phase = 'Beendet'
  else if (status === 'planned') phase = 'Noch nicht gestartet'
  else {
    const current =
      tv.matches.find((m) => m.status === 'live') ??
      tv.boards.slots.map((s) => s.next).find((m) => !!m) ??
      tv.boards.queue[0] ??
      tv.matches.find((m) => m.status === 'ready')
    phase = current ? stageLabel(current, t) : 'Läuft'
  }

  const team = t.mode === 'team'
  return {
    id: t.id,
    name: t.name,
    date: t.date,
    status,
    phase,
    done: tv.done,
    total: tv.total,
    mode: t.mode,
    modeLabel: team ? 'Zweier-Turnier' : 'Einzel',
    sizeLabel: `${t.participants.length} ${team ? 'Teams' : 'Spieler'}`,
    boards: boardCount(t),
    live,
    winner: tv.champion ? sideInfo(t, tv.champion) : null,
    daysUntil,
  }
}

/**
 * Welches Turnier groß oben gezeigt wird: das neueste laufende,
 * sonst das nächste geplante. Die Liste muss nach Datum absteigend sortiert sein.
 */
export function pickFeatured(list: Overview[]): Overview | null {
  const live = list.find((o) => o.status === 'live')
  if (live) return live
  const planned = list.filter((o) => o.status === 'planned').sort((a, b) => a.daysUntil - b.daysUntil)
  return planned[0] ?? null
}

export function untilLabel(days: number): string {
  if (days === 0) return 'heute'
  if (days === 1) return 'morgen'
  if (days > 1) return `in ${days} Tagen`
  return days === -1 ? 'gestern' : `vor ${-days} Tagen`
}

/**
 * Was nach den laufenden Spielen auf den Boards drankommt: je Board das
 * dringendste wartende Spiel, ohne Teilnehmer, die gerade woanders spielen.
 */
export function upNext(tv: TournamentView): Record<number, ResolvedMatch> {
  const busy = new Set<ID>()
  for (const s of tv.boards.slots) for (const m of [s.live, s.next]) for (const id of [m?.a, m?.b]) if (id) busy.add(id)
  const out: Record<number, ResolvedMatch> = {}
  const taken = new Set<ID>()
  for (const s of tv.boards.slots) {
    if (!s.live) continue
    const m = tv.boards.queue.find((q) => !taken.has(q.plan.id) && !(q.a && busy.has(q.a)) && !(q.b && busy.has(q.b)))
    if (!m) continue
    taken.add(m.plan.id)
    out[s.board] = m
  }
  return out
}

/** „Anna & Ben – Carla & David“, auch wenn ein Platz noch offen ist („Sieger Halbfinale 1“) */
export const pairName = (tv: TournamentView, m: ResolvedMatch) => `${slotName(tv, m.a, m.plan.a)} – ${slotName(tv, m.b, m.plan.b)}`

/** Was beim Löschen verloren geht – als Sätze für den Dialog */
export function deleteFacts(tv: TournamentView): { played: number; lines: string[]; counted: boolean } {
  const t = tv.t
  const played = tv.matches.filter((m) => (m.state?.visits.length ?? 0) > 0).length
  const done = tv.matches.filter((m) => m.status === 'done').length
  const live = tv.matches.some((m) => m.status === 'live')
  const counted = !t.noStats && played > 0
  const lines: string[] = []
  if (!played) lines.push('Es wurde noch kein Spiel gespielt.')
  else lines.push(`${done} von ${tv.total} ${tv.total === 1 ? 'Spiel' : 'Spielen'} gespielt${live ? ', gerade laufen Spiele' : ''}. Alle Würfe und Ergebnisse werden mitgelöscht.`)
  if (counted) {
    const champ = tv.finished && tv.champion ? sideInfo(t, tv.champion).name : ''
    lines.push(`Es zählt für die Statistik: Es verschwindet auch aus Rekorden, Ruhmeshalle und Spielerprofilen${champ ? ` – auch der Titel von ${champ}` : ''}.`)
  }
  return { played, lines, counted }
}

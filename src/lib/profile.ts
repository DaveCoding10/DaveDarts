import { addMatch, average, emptyLine, firstNine, type StatLine } from '../domain/stats'
import { nameKey, participantMap, type TournamentView } from '../domain/tournament'
import type { Side } from '../domain/types'
import { buildAllStats, monthYear, roundName } from './allstats'
import { fmt2 } from './format'
import { playerSummaries, type HistoryItem, type RosterEntry } from './players'

// ---------------------------------------------------------------------------
// Spielerprofil: Kennzahlen mit Platz, Average-Verlauf, Bilanz und alle Turniere

export interface Rank {
  place: number
  of: number
}

export interface ChartBar {
  /** kurze Beschriftung unter der Säule */
  label: string
  /** ausführlich für Tooltip und Vorlesen */
  full: string
  value: number
}

export interface ProfileChart {
  /** je Turnier (ab zwei Turnieren) oder je Spiel des letzten Turniers */
  mode: 'tournaments' | 'matches'
  title: string
  bars: ChartBar[]
}

export interface PlayerProfile {
  /** alle Turniere, auch Testturniere */
  tournaments: number
  titles: number
  /** über alle Turniere, die für die Statistik zählen */
  line: StatLine
  /** neuestes zuerst */
  history: HistoryItem[]
  rankAvg: Rank | null
  rankF9: Rank | null
  rank180: Rank | null
  /** so viele Spiele braucht man für die Rangliste */
  minGames: number
  highFinishAt: string
  bestLegAt: string
  last180At: string
  /** Partner in Zweier-Turnieren: häufigster zuerst, bei Gleichstand der neueste */
  partners: { name: string; tournaments: number; titles: number }[]
  live: HistoryItem | null
  chart: ProfileChart | null
}

/** Platz mit Gleichstand: zwei gleich gute teilen sich den Platz. */
function rankOf<T>(list: T[], value: (x: T) => number, isMe: (x: T) => boolean): Rank | null {
  const me = list.find(isMe)
  if (!me) return null
  const mine = value(me)
  const better = list.filter((x) => value(x) > mine + 1e-9).length
  return { place: better + 1, of: list.length }
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

/** „Jan 27“ */
export function shortMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  return `${SHORT_MONTHS[(m || 1) - 1]} ${String(y % 100).padStart(2, '0')}`
}

/** Ø je Spiel in einem Turnier, in der Reihenfolge, in der gespielt wurde */
function matchBars(tv: TournamentView, entry: RosterEntry): ChartBar[] {
  const t = tv.t
  const me = t.players.find((p) => p.id === entry.id) ?? t.players.find((p) => nameKey(p.name) === nameKey(entry.name))
  if (!me) return []
  const parts = participantMap(t)
  const out: ChartBar[] = []
  const ms = tv.matches.filter((m) => m.view && m.a && m.b && (m.state?.visits.length ?? 0) > 0).sort((a, b) => (a.state?.updatedAt ?? 0) - (b.state?.updatedAt ?? 0))
  for (const m of ms) {
    const sides = [parts[m.a!], parts[m.b!]]
    const s = sides.findIndex((p) => p?.playerIds.includes(me.id))
    if (s < 0) continue
    const one = emptyLine(me.id, me.name)
    addMatch(one, m.view!, s as Side, t.mode === 'team' ? me.id : null, true)
    if (!one.darts) continue
    const n = out.length + 1
    const state = m.view!.finished ? (m.view!.winner === s ? 'gewonnen' : 'verloren') : 'läuft'
    out.push({ label: String(n), full: `Spiel ${n} · ${roundName(m, t)} gegen ${sides[1 - s]?.name ?? '?'} (${state}): Ø ${fmt2(average(one))}`, value: average(one) })
  }
  return out
}

/**
 * Alles für das Profil eines Spielers.
 * views: alle Turniere · today: yyyy-mm-dd
 */
export function buildProfile(entry: RosterEntry, views: TournamentView[], roster: RosterEntry[], today: string): PlayerProfile {
  const sum = playerSummaries(views, roster)[entry.id] ?? { tournaments: 0, titles: 0, line: emptyLine(entry.id, entry.name), history: [] }
  const all = buildAllStats(views, roster, 'player', null, today)
  const row = all.rows.find((r) => r.who.key === entry.id)
  const line = row?.line ?? emptyLine(entry.id, entry.name)
  const isMe = (r: (typeof all.rows)[number]) => r.who.key === entry.id

  const ranked = all.rows.filter((r) => r.ranked)
  const rankAvg = row?.ranked ? rankOf(ranked, (r) => average(r.line), isMe) : null
  const rankF9 =
    row?.ranked && line.f9Darts
      ? rankOf(
          ranked.filter((r) => r.line.f9Darts > 0),
          (r) => firstNine(r.line),
          isMe,
        )
      : null
  const rank180 = line.t180
    ? rankOf(
        all.rows.filter((r) => r.line.t180 > 0),
        (r) => r.line.t180,
        isMe,
      )
    : null

  const counted = sum.history.filter((h) => !h.test)
  const oldestFirst = [...counted].reverse()
  const highFinishAt = line.highFinish ? (oldestFirst.find((h) => h.line.highFinish === line.highFinish)?.name ?? '') : ''
  const bestLegAt = line.bestLeg ? (oldestFirst.find((h) => h.line.bestLeg === line.bestLeg)?.name ?? '') : ''
  const last180At = counted.find((h) => h.line.t180 > 0)?.name ?? ''

  // Partner im Zweier-Team (Liste ist neuestes zuerst)
  const mates = new Map<string, { name: string; tournaments: number; titles: number; order: number }>()
  sum.history.forEach((h, i) => {
    if (!h.team || !h.partner) return
    const m = mates.get(h.partner) ?? { name: h.partner, tournaments: 0, titles: 0, order: i }
    m.tournaments++
    if (h.win) m.titles++
    mates.set(h.partner, m)
  })
  const partners = [...mates.values()].sort((a, b) => b.tournaments - a.tournaments || b.titles - a.titles || a.order - b.order).map(({ name, tournaments, titles }) => ({ name, tournaments, titles }))

  // Average-Verlauf: je Turnier, sonst je Spiel des letzten Turniers
  let chart: ProfileChart | null = null
  const withDarts = oldestFirst.filter((h) => h.line.darts > 0)
  if (withDarts.length >= 2) {
    chart = {
      mode: 'tournaments',
      title: 'Average je Turnier',
      bars: withDarts.map((h) => ({ label: shortMonth(h.date), full: `${h.name} (${monthYear(h.date)}): Ø ${fmt2(average(h.line))}`, value: average(h.line) })),
    }
  } else if (withDarts.length === 1) {
    const tv = views.find((v) => v.t.id === withDarts[0].tid)
    const bars = tv ? matchBars(tv, entry) : []
    if (bars.length) chart = { mode: 'matches', title: `Average je Spiel · ${withDarts[0].name}`, bars }
  }

  return {
    tournaments: sum.tournaments,
    titles: sum.titles,
    line,
    history: sum.history,
    rankAvg,
    rankF9,
    rank180,
    minGames: all.minGames,
    highFinishAt,
    bestLegAt,
    last180At,
    partners,
    live: sum.history.find((h) => h.running) ?? null,
    chart,
  }
}

/** Unterzeile unter dem Namen, z. B. „9 Turniere seit Januar 2025 · Gerade live: Neujahrsturnier 2027 mit Ben“ */
export function profileSubline(p: PlayerProfile): string {
  const parts: string[] = []
  if (!p.tournaments) parts.push('Noch in keinem Turnier')
  else if (p.tournaments === 1) parts.push(`1 Turnier · ${p.history[0].name}`)
  else parts.push(`${p.tournaments} Turniere seit ${monthYear(p.history[p.history.length - 1].date)}`)
  if (p.live) parts.push(`Gerade live: ${p.live.name}${p.live.team && p.live.partner ? ` mit ${p.live.partner}` : ''}`)
  return parts.join(' · ')
}

/** Achse für den Average-Verlauf: Säulen beginnen bei 0, oben runde Zehner bzw. Zwanziger mit etwas Luft */
export function chartAxis(values: number[]): { lo: number; hi: number; ticks: number[] } {
  const max = Math.max(0, ...values)
  const step = max + 3 > 60 ? 20 : 10
  const hi = Math.max(20, Math.ceil((max + 3) / step) * step)
  const ticks: number[] = []
  for (let v = 0; v <= hi; v += step) ticks.push(v)
  return { lo: 0, hi, ticks }
}

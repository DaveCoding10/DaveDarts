import { average, doubleRate, emptyLine, addMatch, type StatLine } from '../domain/stats'
import { nameKey, participantMap, type ResolvedMatch, type StatsBy, type TournamentView } from '../domain/tournament'
import type { ID, Participant, Player, Side, Tournament } from '../domain/types'
import { fmt2, pct } from './format'
import type { RosterEntry } from './players'

// ---------------------------------------------------------------------------
// Statistiken über alle Turniere: Ruhmeshalle, Rekorde, Ewige Tabelle

/** Wer einen Wert hält: ein Spieler oder ein Team (Namen für die Fotos) */
export interface Who {
  key: string
  name: string
  players: string[]
}

/** Wo ein Wert gefallen ist */
export interface Moment {
  tid: ID
  mid: ID
  tournament: string
  date: string
  /** z. B. „Gruppe A“ oder „Halbfinale“ */
  stage: string
  /** Gegner */
  vs: string
}

export interface RecordEntry {
  who: Who
  value: number
  moment?: Moment
  /** z. B. „in 12 Spielen“ */
  note?: string
  /** Reihenfolge, in der es passiert ist (bei Gleichstand steht der Frühere oben) */
  seq: number
}

export type RecordKind = 'finish' | 'matchAvg' | 'leg' | 't180' | 'doubles' | 'streak'

export interface RecordBoard {
  kind: RecordKind
  title: string
  /** Regel als Satz, z. B. „Zählt ab 20 Darts aufs Doppel.“ */
  rule?: string
  /** Kürzestes Leg: Startwert der verglichenen Legs (z. B. 501) */
  start?: number
  /** bester Wert zuerst */
  entries: RecordEntry[]
}

export interface TableRow {
  who: Who
  tournaments: number
  titles: number
  line: StatLine
  /** genug Spiele für die Rangliste */
  ranked: boolean
}

export interface HallCard {
  tid: ID
  name: string
  date: string
  team: boolean
  champions: string[]
  /** z. B. „Finale 2:1 gegen Emil & Mia“ */
  final: string
}

export interface NextUp {
  tid: ID
  name: string
  date: string
  live: boolean
}

export interface AllStats {
  /** Turniere, die mitzählen und in denen schon gespielt wurde */
  tournaments: number
  players: number
  games: number
  since: string | null
  /** Testturniere, die nicht mitzählen */
  excluded: Tournament[]
  rows: TableRow[]
  minGames: number
  records: Record<RecordKind, RecordBoard>
  hall: HallCard[]
  next: NextUp | null
  /** Zählt ein Zweier-Turnier mit? (sonst gibt es keine Team-Ansicht) */
  hasTeams: boolean
}

export const RECORD_KINDS: RecordKind[] = ['finish', 'matchAvg', 'leg', 't180', 'doubles', 'streak']

/** Ein Spiel-Ø zählt erst ab so vielen Darts (sonst wäre ein einzelner 180er ein Rekord). */
const MIN_AVG_DARTS = 12
const TOP = 10

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

export function monthYear(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  return `${MONTHS[(m || 1) - 1]} ${y}`
}

/** Wert eines Rekords zum Anzeigen */
export function recordValue(kind: RecordKind, v: number): string {
  if (kind === 'matchAvg') return fmt2(v)
  if (kind === 'leg') return `${v} Darts`
  if (kind === 'doubles') return pct(v)
  if (kind === 'streak') return v === 1 ? '1 Spiel' : `${v} Spiele`
  return String(v)
}

/** Runde eines Spiels für Rekorde: „Gruppe A“, „Spieltag 3“, „Halbfinale“ */
export function roundName(m: ResolvedMatch, t: Tournament): string {
  const p = m.plan
  if (p.stage === 'group') return t.groups.find((g) => g.id === p.groupId)?.name ?? 'Gruppenphase'
  if (p.stage === 'league') return `Spieltag ${p.round + 1}`
  if (p.stage === 'third') return 'Spiel um Platz 3'
  return p.label.replace(/\s+\d+$/, '')
}

/** Ergebnis aus Sicht des Siegers, z. B. „2:1“ */
function score(m: ResolvedMatch): string {
  const v = m.view
  if (!v || v.winner === null) return ''
  const w = v.winner
  const [a, b] = v.withSets ? v.setsWon : v.legsWonTotal
  return w === 0 ? `${a}:${b}` : `${b}:${a}`
}

function finalLine(tv: TournamentView): string {
  const parts = participantMap(tv.t)
  const final = tv.matches
    .filter((m) => m.plan.stage === 'ko' && m.status === 'done' && m.winner === tv.champion)
    .sort((a, b) => b.plan.round - a.plan.round)[0]
  if (final) {
    const loser = final.loser ? parts[final.loser]?.name : undefined
    return loser ? `Finale ${score(final)} gegen ${loser}` : 'Turniersieg'
  }
  if (tv.t.settings.format === 'league') return 'Liga · Tabellenerster'
  return 'Turniersieg'
}

/** Spieler über alle Turniere erkennen: über die ID der Spielerliste, sonst über den Namen. */
function identities(roster: RosterEntry[]) {
  const ids = new Map(roster.map((e) => [e.id, e]))
  const keys = new Map(roster.map((e) => [nameKey(e.name), e]))
  const player = (p: Player | undefined): Who => {
    if (!p) return { key: '?', name: '?', players: ['?'] }
    const e = ids.get(p.id) ?? keys.get(nameKey(p.name))
    const name = e?.name ?? p.name
    return { key: e ? e.id : 'n:' + nameKey(p.name), name, players: [name] }
  }
  const team = (part: Participant, byId: Record<ID, Player>): Who => {
    const ps = part.playerIds.map((id) => player(byId[id]))
    if (ps.length === 1) return ps[0]
    return {
      key: ps
        .map((p) => p.key)
        .sort()
        .join('+'),
      name: ps.map((p) => p.name).join(' & '),
      players: ps.map((p) => p.name),
    }
  }
  return { player, team }
}

interface Streak {
  who: Who
  results: { won: boolean; moment: Moment; seq: number }[]
}

/**
 * Alles für die Statistikseite.
 * views: alle Turniere · by: Spieler oder Teams · onlyTid: nur ein Turnier · today: yyyy-mm-dd
 */
export function buildAllStats(views: TournamentView[], roster: RosterEntry[], by: StatsBy, onlyTid: ID | null, today: string): AllStats {
  const { player, team } = identities(roster)
  const excluded = views.filter((tv) => tv.t.noStats).map((tv) => tv.t)
  const counted = views
    .filter((tv) => !tv.t.noStats && (!onlyTid || tv.t.id === onlyTid))
    .sort((a, b) => a.t.date.localeCompare(b.t.date) || a.t.createdAt - b.t.createdAt)
  const played = (tv: TournamentView) => tv.matches.some((m) => (m.state?.visits.length ?? 0) > 0)

  const rows = new Map<string, TableRow>()
  const row = (who: Who) => {
    let r = rows.get(who.key)
    if (!r) rows.set(who.key, (r = { who, tournaments: 0, titles: 0, line: emptyLine(who.key, who.name), ranked: false }))
    return r
  }
  const finishes: RecordEntry[] = []
  const matchAvgs: RecordEntry[] = []
  const legs: { e: RecordEntry; start: number }[] = []
  const streaks = new Map<string, Streak>()
  const playerKeys = new Set<string>()
  let games = 0
  let seq = 0
  let tournaments = 0
  let since: string | null = null
  const hasTeams = counted.some((tv) => tv.t.mode === 'team' && played(tv))

  for (const tv of counted) {
    const t = tv.t
    if (!played(tv)) continue
    tournaments++
    since = since ?? t.date
    const parts = participantMap(t)
    const byId: Record<ID, Player> = Object.fromEntries(t.players.map((p) => [p.id, p]))
    for (const p of t.players) playerKeys.add(player(p).key)
    // In der Team-Ansicht zählen nur Zweier-Turniere
    const use = by === 'player' || t.mode === 'team'
    const whosOf = (part: Participant): { who: Who; pid: ID | null }[] =>
      by === 'player' ? part.playerIds.map((pid) => ({ who: player(byId[pid]), pid: t.mode === 'team' ? pid : null })) : [{ who: team(part, byId), pid: null }]

    if (use) {
      for (const part of t.participants) for (const { who } of whosOf(part)) row(who).tournaments++
      if (tv.finished && tv.champion && parts[tv.champion]) for (const { who } of whosOf(parts[tv.champion])) row(who).titles++
    }

    const ms = tv.matches
      .filter((m) => m.view && m.a && m.b && (m.state?.visits.length ?? 0) > 0)
      .sort((a, b) => (a.state?.updatedAt ?? 0) - (b.state?.updatedAt ?? 0))
    for (const m of ms) {
      const view = m.view!
      const sides = [parts[m.a!], parts[m.b!]] as const
      if (!sides[0] || !sides[1]) continue
      seq++
      if (view.finished) games++
      if (!use) continue
      const moment = (s: Side): Moment => ({ tid: t.id, mid: m.plan.id, tournament: t.name, date: t.date, stage: roundName(m, t), vs: sides[1 - s].name })
      for (const s of [0, 1] as Side[]) {
        for (const { who, pid } of whosOf(sides[s])) {
          addMatch(row(who).line, view, s, pid, true)
          const one = emptyLine(who.key, who.name)
          addMatch(one, view, s, pid, true)
          // Nur beendete Spiele: ein laufendes Spiel schwankt noch
          if (view.finished && one.darts >= MIN_AVG_DARTS) matchAvgs.push({ who, value: average(one), moment: moment(s), seq })
          if (view.finished) {
            let st = streaks.get(who.key)
            if (!st) streaks.set(who.key, (st = { who, results: [] }))
            st.results.push({ won: view.winner === s, moment: moment(s), seq })
          }
        }
      }
      for (const leg of view.legs) {
        for (const v of leg.visits) {
          if (!v.c) continue
          const who = by === 'player' ? player(byId[v.p]) : team(sides[v.s], byId)
          finishes.push({ who, value: v.pts, moment: moment(v.s), seq })
        }
        if (leg.winner !== null && !leg.limit) {
          const darts = leg.visits.filter((v) => v.s === leg.winner).reduce((n, v) => n + v.d, 0)
          if (darts > 0) legs.push({ e: { who: team(sides[leg.winner], byId), value: darts, moment: moment(leg.winner), seq }, start: t.settings.match.startScore })
        }
      }
    }
  }

  // Rangliste: wer genug gespielt hat, nach Ø
  const all = [...rows.values()].filter((r) => r.line.matches > 0 || r.line.darts > 0)
  const maxGames = Math.max(0, ...all.map((r) => r.line.matches))
  const minGames = Math.min(10, Math.max(1, Math.ceil(maxGames * 0.4)))
  for (const r of all) r.ranked = r.line.matches >= minGames && r.line.darts > 0
  all.sort((a, b) => Number(b.ranked) - Number(a.ranked) || average(b.line) - average(a.line) || a.who.name.localeCompare(b.who.name, 'de'))

  const best = (list: RecordEntry[], lower = false) =>
    list.sort((a, b) => (lower ? a.value - b.value : b.value - a.value) || a.seq - b.seq).slice(0, TOP)

  // Kürzestes Leg: nur Legs mit dem üblichen Startwert vergleichen (501 ist nicht 301)
  const starts = new Map<number, number>()
  for (const l of legs) starts.set(l.start, (starts.get(l.start) ?? 0) + 1)
  const mainStart = [...starts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0]

  const withLines = all.filter((r) => r.line.darts > 0)
  const maxDD = Math.max(0, ...withLines.map((r) => r.line.doubleDarts))
  const minDD = Math.min(50, Math.max(5, Math.round(maxDD * 0.3)))
  const games180 = (r: TableRow) => (r.line.matches === 1 ? 'in 1 Spiel' : `in ${r.line.matches} Spielen`)

  const streakEntries: RecordEntry[] = []
  for (const st of streaks.values()) {
    let b: { len: number; from: Moment; to: Moment; end: number; seq: number } | null = null
    let len = 0
    let from: Moment | null = null
    for (let i = 0; i < st.results.length; i++) {
      const r = st.results[i]
      if (!r.won) {
        len = 0
        continue
      }
      if (len === 0) from = r.moment
      len++
      if (!b || len > b.len) b = { len, from: from ?? r.moment, to: r.moment, end: i, seq: r.seq }
    }
    if (!b) continue
    const span = b.from.tid === b.to.tid ? b.to.tournament : `${b.from.tournament} bis ${b.to.tournament}`
    const ongoing = b.end === st.results.length - 1
    streakEntries.push({ who: st.who, value: b.len, moment: b.to, note: ongoing ? `${span} · läuft noch` : span, seq: b.seq })
  }

  const records: Record<RecordKind, RecordBoard> = {
    finish: { kind: 'finish', title: 'Höchstes Finish', entries: best(finishes) },
    matchAvg: { kind: 'matchAvg', title: 'Bester Spiel-Ø', rule: `Ein Spiel zählt ab ${MIN_AVG_DARTS} eigenen Darts.`, entries: best(matchAvgs) },
    leg: {
      kind: 'leg',
      title: 'Kürzestes Leg',
      rule: mainStart ? `Nur Legs mit Start bei ${mainStart}.` : undefined,
      start: mainStart,
      entries: best(
        legs.filter((l) => l.start === mainStart).map((l) => l.e),
        true,
      ),
    },
    t180: {
      kind: 't180',
      title: 'Meiste 180er',
      entries: best(withLines.filter((r) => r.line.t180 > 0).map((r, i) => ({ who: r.who, value: r.line.t180, note: games180(r), seq: i }))),
    },
    doubles: {
      kind: 'doubles',
      title: 'Beste Doppelquote',
      rule: `Zählt ab ${minDD} Darts aufs Doppel.`,
      entries: best(
        withLines
          .filter((r) => r.line.doubleDarts >= minDD)
          .map((r, i) => ({ who: r.who, value: doubleRate(r.line), note: `${r.line.checkouts} von ${r.line.doubleDarts} Darts`, seq: i })),
      ),
    },
    streak: { kind: 'streak', title: 'Längste Siegesserie', entries: best(streakEntries.filter((e) => e.value >= 2)) },
  }

  // Ruhmeshalle: alle Turniersiege, das neueste zuerst
  const hall: HallCard[] = []
  for (const tv of [...counted].reverse()) {
    const t = tv.t
    if (!tv.finished || !tv.champion) continue
    const part = participantMap(t)[tv.champion]
    if (!part) continue
    const byId: Record<ID, Player> = Object.fromEntries(t.players.map((p) => [p.id, p]))
    hall.push({ tid: t.id, name: t.name, date: t.date, team: t.mode === 'team', champions: part.playerIds.map((id) => player(byId[id]).name), final: finalLine(tv) })
  }

  // Was als Nächstes kommt: ein laufendes Turnier, sonst das nächste geplante
  const open = views.filter((tv) => !tv.t.noStats && !tv.finished && (!onlyTid || tv.t.id === onlyTid))
  const live = open.filter(played).sort((a, b) => b.t.date.localeCompare(a.t.date))[0]
  const planned = open.filter((tv) => !played(tv) && tv.t.date >= today).sort((a, b) => a.t.date.localeCompare(b.t.date))[0]
  const nextTv = live ?? planned
  const next = nextTv ? { tid: nextTv.t.id, name: nextTv.t.name, date: nextTv.t.date, live: nextTv === live } : null

  return {
    tournaments,
    players: playerKeys.size,
    games,
    since,
    excluded,
    rows: all,
    minGames,
    records,
    hall,
    next,
    hasTeams,
  }
}

/** Untertitel, z. B. „5 Turniere · 31 Spieler · 286 Spiele · seit Januar 2023“ */
export function statsLine(s: AllStats): string {
  if (!s.tournaments) return 'Noch kein Spiel eingetragen'
  const parts = [s.tournaments === 1 ? '1 Turnier' : `${s.tournaments} Turniere`, `${s.players} Spieler`, s.games === 1 ? '1 Spiel' : `${s.games} Spiele`]
  if (s.since && s.tournaments > 1) parts.push(`seit ${monthYear(s.since)}`)
  return parts.join(' · ')
}

/** Wo bzw. wie ein Rekord entstand – für Kachel und Bestenliste */
export function recordWhen(board: RecordBoard, i = 0): string {
  const e = board.entries[i]
  if (!e) return ''
  if (board.kind === 'streak' || board.kind === 't180' || board.kind === 'doubles') return e.note ?? ''
  return e.moment ? `${e.moment.tournament} · ${e.moment.stage}` : (e.note ?? '')
}

/** Link zum Spielerprofil (nur für Spieler aus der Spielerliste, nicht für Teams) */
export const profileLink = (key: string) => (key.startsWith('n:') || key.includes('+') ? null : `/spieler?profil=${encodeURIComponent(key)}`)

import { average } from '../domain/stats'
import { nameKey, participantMap, type ResolvedMatch, type TournamentView } from '../domain/tournament'
import type { ID, Side } from '../domain/types'
import { buildAllStats, recordValue, roundName, type AllStats, type RecordEntry, type RecordKind, type TableRow } from './allstats'
import { fmt2 } from './format'
import type { RosterEntry } from './players'

// ---------------------------------------------------------------------------
// Fernseher: Bestwerte und Spieler-Statistik des laufenden Turniers

export type TodayKind = 'finish' | 'score' | 'matchAvg' | 'leg' | 't180'

export interface TodayBest {
  kind: TodayKind
  title: string
  value: string
  /** Wer den Wert hält: Name und Fotos */
  who: string
  players: string[]
  /** z. B. „Gruppe B · gegen Ole & Paula“ oder „Kai 3 · Rosa 2 · Mia 1“ */
  where: string
}

export interface TvStats {
  /** alle Turniere, die zählen – mit diesem */
  all: AllStats
  /** der Stand vor diesem Turnier */
  before: AllStats
  /** zählt dieses Turnier für die Statistik? */
  counted: boolean
  today: TodayBest[]
  /** Jeder Spieler, der heute schon geworfen hat – bester Ø zuerst */
  players: TableRow[]
  /** Spieler, die noch nicht geworfen haben */
  waiting: number
}

/** 180er eines Turniers insgesamt */
export function count180(tv: TournamentView): number {
  let n = 0
  for (const m of tv.matches) for (const leg of m.view?.legs ?? []) for (const v of leg.visits) if (v.pts === 180) n++
  return n
}

export interface TopScore {
  value: number
  /** jedes Mal, als sie geworfen wurde – das erste Mal zuerst */
  hits: { pid: ID; m: ResolvedMatch; s: Side }[]
}

/** Höchste Aufnahme eines Turniers (überworfene und der Bull-Wurf zählen nicht) */
export function topScore(tv: TournamentView): TopScore | null {
  let top: TopScore | null = null
  const ms = tv.matches.filter((m) => m.view).sort((a, b) => (a.state?.updatedAt ?? 0) - (b.state?.updatedAt ?? 0))
  for (const m of ms)
    for (const leg of m.view!.legs)
      for (const v of leg.visits) {
        if (v.b || v.bull || v.pts <= 0) continue
        if (!top || v.pts > top.value) top = { value: v.pts, hits: [] }
        if (v.pts === top.value) top.hits.push({ pid: v.p, m, s: v.s })
      }
  return top
}

const where = (e: RecordEntry) => (e.moment ? [e.moment.stage, e.moment.vs ? `gegen ${e.moment.vs}` : ''].filter(Boolean).join(' · ') : (e.note ?? ''))

/** „auch Ole, Anna und 4 weitere“ */
function alsoText(also: string[]): string {
  if (also.length > 3) return `auch ${also.slice(0, 2).join(', ')} und ${also.length - 2} weitere`
  return also.length ? `auch ${also.join(', ').replace(/, ([^,]*)$/, ' und $1')}` : ''
}

/**
 * Alles, was die Seitenleiste im Wechsel braucht.
 * views: alle Turniere · tv: das Turnier auf dem Fernseher · today: yyyy-mm-dd
 */
export function buildTvStats(views: TournamentView[], roster: RosterEntry[], tv: TournamentView, today: string): TvStats {
  const others = views.filter((v) => v.t.id !== tv.t.id)
  const all = buildAllStats([...others, tv], roster, 'player', null, today)
  const before = buildAllStats(others, roster, 'player', null, today)
  // Auch ein Testturnier zeigt seine Bestwerte und Spieler
  const cur = buildAllStats([{ ...tv, t: { ...tv.t, noStats: false } }], roster, 'player', null, today)
  const out: TodayBest[] = []

  const add = (kind: Exclude<TodayKind, 't180' | 'score'>, title: string) => {
    const e = cur.records[kind].entries[0]
    if (e) out.push({ kind, title, value: recordValue(kind as RecordKind, e.value), who: e.who.name, players: e.who.players, where: where(e) })
  }
  add('finish', 'Höchstes Finish')

  const top = topScore(tv)
  if (top) {
    const names = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
    const parts = participantMap(tv.t)
    const first = top.hits[0]
    const who = names[first.pid] ?? '?'
    const also = [...new Set(top.hits.map((h) => names[h.pid] ?? '?'))].filter((n) => n !== who)
    const vs = parts[(first.s === 0 ? first.m.b : first.m.a) ?? '']?.name
    const at = top.hits.length > 1 ? [`${top.hits.length}× geworfen`, alsoText(also)] : [roundName(first.m, tv.t), vs ? `gegen ${vs}` : '']
    out.push({ kind: 'score', title: 'Höchste Aufnahme', value: String(top.value), who, players: [who], where: at.filter(Boolean).join(' · ') })
  }

  add('matchAvg', 'Bester Spiel-Ø')
  add('leg', 'Kürzestes Leg')

  const total = count180(tv)
  if (total > 0) {
    const throwers = cur.rows.filter((r) => r.line.t180 > 0).sort((a, b) => b.line.t180 - a.line.t180 || a.who.name.localeCompare(b.who.name, 'de'))
    out.push({
      kind: 't180',
      title: '180er heute',
      value: String(total),
      who: throwers[0]?.who.name ?? '',
      players: throwers[0] ? throwers[0].who.players : [],
      where: throwers
        .slice(0, 4)
        .map((r) => `${r.who.name} ${r.line.t180}`)
        .join(' · '),
    })
  }

  const players = cur.rows.filter((r) => r.line.darts > 0).sort(byToday)
  const waiting = Math.max(0, tv.t.players.length - players.length)
  return { all, before, counted: !tv.t.noStats, today: out, players, waiting }
}

/** Reihenfolge „Spieler heute“: bester Ø zuerst, bei Gleichstand wer mehr geworfen hat */
export function byToday(a: TableRow, b: TableRow): number {
  return average(b.line) - average(a.line) || b.line.darts - a.line.darts || a.who.name.localeCompare(b.who.name, 'de')
}

/** Spieler-Seiten am Fernseher: höchstens so viele Zeilen pro Seite, gleichmäßig verteilt (24 → 2 × 12) */
export function playerPages<T>(rows: T[], max = 12): T[][] {
  if (!rows.length) return []
  const n = Math.ceil(rows.length / max)
  const per = Math.ceil(rows.length / n)
  return Array.from({ length: n }, (_, i) => rows.slice(i * per, (i + 1) * per))
}

// ---------------------------------------------------------------------------
// Siegerehrung: Ewige Tabelle mit Auf- und Absteigern

export interface MoveRow {
  rank: number
  row: TableRow
  /** Plätze gewonnen (positiv) oder verloren; null = neu in der Rangliste */
  move: number | null
}

/** Die besten der Ewigen Tabelle – und wie weit sie sich mit diesem Turnier bewegt haben. */
export function tableMoves(s: TvStats, top = 5): MoveRow[] {
  const ranked = (rows: TableRow[]) => rows.filter((r) => r.ranked)
  const was = new Map(ranked(s.before.rows).map((r, i) => [r.who.key, i + 1]))
  return ranked(s.all.rows)
    .slice(0, top)
    .map((row, i) => {
      const before = was.get(row.who.key)
      return { rank: i + 1, row, move: before === undefined ? null : before - (i + 1) }
    })
}

/** „Mia springt auf Platz 3“ – für die Sieger zuerst, sonst der größte Sprung */
export function moveNote(moves: MoveRow[], champions: string[]): string {
  const keys = new Set(champions.map(nameKey))
  const up = moves.filter((m) => (m.move ?? 0) > 0)
  const pick = up.find((m) => keys.has(nameKey(m.row.who.name))) ?? [...up].sort((a, b) => (b.move ?? 0) - (a.move ?? 0))[0]
  return pick ? `${pick.row.who.name} springt auf Platz ${pick.rank}` : ''
}

export const avgText = (r: TableRow) => (r.line.darts ? fmt2(average(r.line)) : '–')

/** „Der erste Titel für beide“, „Der 3. Titel“ oder „Anna: 2. Titel · Jonas: 1. Titel“ */
export function titleNote(s: TvStats, champions: string[]): string {
  if (!s.counted || !champions.length) return ''
  const titles = champions.map((n) => s.all.rows.find((r) => nameKey(r.who.name) === nameKey(n))?.titles ?? 0)
  if (titles.some((n) => n < 1)) return ''
  const both = champions.length > 1 ? (champions.length === 2 ? ' für beide' : ' für alle') : ''
  if (titles.every((n) => n === titles[0])) return titles[0] === 1 ? `Der erste Titel${both}` : `Der ${titles[0]}. Titel${both}`
  return champions.map((n, i) => `${n}: ${titles[i]}. Titel`).join(' · ')
}

// ---------------------------------------------------------------------------
// Vor dem Start: wo die Titelverteidiger diesmal spielen

/** Hat schon ein Spiel begonnen? Vorher zeigt der Fernseher „Gleich geht's los“. */
export function hasStarted(tv: TournamentView): boolean {
  return tv.matches.some((m) => m.status === 'live' || m.status === 'done' || (m.state?.visits.length ?? 0) > 0)
}

/** „Diesmal getrennt: Anna spielt mit Ben in Gruppe A, Jonas mit Ida in Gruppe B.“ */
export function defenderNote(tv: TournamentView, champions: string[]): string {
  const t = tv.t
  const byName = new Map(t.players.map((p) => [nameKey(p.name), p]))
  const names = Object.fromEntries(t.players.map((p) => [p.id, p.name]))
  const parts = participantMap(t)
  const groupOf = (pid: ID) => (t.settings.format === 'groups' ? t.groups.find((g) => g.participantIds.includes(pid))?.name : undefined)
  const found = champions
    .map((n) => {
      const p = byName.get(nameKey(n))
      const part = p ? t.participants.find((x) => x.playerIds.includes(p.id)) : undefined
      return p && part ? { name: p.name, id: p.id, part } : null
    })
    .filter((x) => x !== null)
  if (!found.length) return ''
  const inGroup = (pid: ID) => {
    const g = groupOf(pid)
    return g ? ` in ${g}` : ''
  }
  if (found.length > 1 && found.every((f) => f.part.id === found[0].part.id)) {
    const part = parts[found[0].part.id]
    return `Wieder zusammen am Start: ${part?.name ?? found.map((f) => f.name).join(' & ')}${inGroup(found[0].part.id)}.`
  }
  const one = (f: (typeof found)[number], first: boolean) => {
    const mates = f.part.playerIds.filter((id) => id !== f.id).map((id) => names[id] ?? '?')
    const rest = `${mates.length ? ` mit ${mates.join(' & ')}` : ''}${inGroup(f.part.id)}`
    return rest ? `${f.name}${first ? ' spielt' : ''}${rest}` : f.name
  }
  const text = found.map((f, i) => one(f, i === 0)).join(', ')
  if (found.length > 1) return `Diesmal getrennt: ${text}.`
  if (champions.length > 1) return `Diesmal ohne ${champions.find((n) => nameKey(n) !== nameKey(found[0].name))}: ${text}.`
  return `Wieder dabei: ${text}.`
}

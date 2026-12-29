import { dartLabel } from '../domain/darts'
import { average } from '../domain/stats'
import { nameKey, participantMap, type ResolvedMatch, type TournamentView } from '../domain/tournament'
import type { ID, Side } from '../domain/types'
import { buildAllStats, recordValue, roundName, type AllStats, type RecordEntry, type RecordKind, type TableRow } from './allstats'
import { fmt2 } from './format'
import type { RosterEntry } from './players'

// ---------------------------------------------------------------------------
// Fernseher: Bestwerte des laufenden Turniers im Vergleich zu den Rekorden aller Zeiten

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
  /** Der bisherige Rekord (ohne dieses Turnier) */
  record: { label: string; value: string; who: string } | null
  /** Wie nah am Rekord: 0 … 1 */
  frac: number
  /** z. B. „35 fehlen zum Rekord“ */
  rest: string
  /** besser als der bisherige Rekord */
  beaten: boolean
}

export interface TvStats {
  /** alle Turniere, die zählen – mit diesem */
  all: AllStats
  /** der Stand vor diesem Turnier */
  before: AllStats
  /** zählt dieses Turnier für die Statistik? */
  counted: boolean
  today: TodayBest[]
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
const holder = (e: RecordEntry) => [e.who.name, e.moment?.tournament].filter(Boolean).join(' · ')

/**
 * Alles, was die Seitenleiste im Wechsel braucht.
 * views: alle Turniere · tv: das Turnier auf dem Fernseher · today: yyyy-mm-dd
 */
export function buildTvStats(views: TournamentView[], roster: RosterEntry[], tv: TournamentView, today: string): TvStats {
  const others = views.filter((v) => v.t.id !== tv.t.id)
  const all = buildAllStats([...others, tv], roster, 'player', null, today)
  const before = buildAllStats(others, roster, 'player', null, today)
  // Auch ein Testturnier zeigt seine Bestwerte – es zählt nur nicht für die Rekorde
  const cur = buildAllStats([{ ...tv, t: { ...tv.t, noStats: false } }], roster, 'player', null, today)
  const counted = !tv.t.noStats
  const better = counted ? 'Neuer Rekord' : 'Besser als der Rekord'
  const out: TodayBest[] = []

  const add = (kind: Exclude<TodayKind, 't180' | 'score'>, title: string, lower = false) => {
    const e = cur.records[kind].entries[0]
    if (!e) return
    let rec: RecordEntry | undefined = before.records[kind].entries[0]
    // Kürzestes Leg: nur vergleichen, wenn beide bei derselben Zahl starten
    if (kind === 'leg' && before.records.leg.start !== tv.t.settings.match.startScore) rec = undefined
    const show = (v: number) => recordValue(kind as RecordKind, v)
    let frac = 1
    let rest = 'Der erste Rekord'
    let beaten = !rec
    if (rec) {
      const diff = lower ? e.value - rec.value : rec.value - e.value
      frac = Math.max(0, Math.min(1, lower ? rec.value / e.value : e.value / rec.value))
      beaten = diff < 0
      if (diff < 0) rest = `${better} · bisher ${show(rec.value)}`
      else if (diff === 0) rest = 'Rekord eingestellt'
      else if (kind === 'leg') rest = diff === 1 ? '1 Dart mehr als der Rekord' : `${diff} Darts mehr als der Rekord`
      else rest = `${kind === 'matchAvg' ? fmt2(diff) : diff} fehlen zum Rekord`
    } else if (!counted) rest = 'Testturnier – zählt nicht für die Rekorde'
    out.push({
      kind,
      title,
      value: show(e.value),
      who: e.who.name,
      players: e.who.players,
      where: where(e),
      record: rec ? { label: 'Rekord', value: show(rec.value), who: holder(rec) } : null,
      frac,
      rest,
      beaten,
    })
  }
  add('finish', 'Höchstes Finish')

  // Höchste Aufnahme: gegen die höchste Aufnahme aus allen Turnieren davor
  const top = topScore(tv)
  if (top) {
    const names = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
    const parts = participantMap(tv.t)
    const first = top.hits[0]
    const who = names[first.pid] ?? '?'
    const also = [...new Set(top.hits.map((h) => names[h.pid] ?? '?'))].filter((n) => n !== who)
    const vs = parts[(first.s === 0 ? first.m.b : first.m.a) ?? '']?.name
    // „8× geworfen · auch Ole, Anna und 4 weitere“
    const alsoText = also.length > 3 ? `auch ${also.slice(0, 2).join(', ')} und ${also.length - 2} weitere` : also.length ? `auch ${also.join(', ').replace(/, ([^,]*)$/, ' und $1')}` : ''
    const at = top.hits.length > 1 ? [`${top.hits.length}× geworfen`, alsoText] : [roundName(first.m, tv.t), vs ? `gegen ${vs}` : '']
    let rec: { value: number; who: string } | null = null
    for (const v of [...others].filter((x) => !x.t.noStats).sort((a, b) => a.t.date.localeCompare(b.t.date) || a.t.createdAt - b.t.createdAt)) {
      const x = topScore(v)
      if (x && (!rec || x.value > rec.value)) rec = { value: x.value, who: [v.t.players.find((p) => p.id === x.hits[0].pid)?.name, v.t.name].filter(Boolean).join(' · ') }
    }
    let frac = 1
    let rest = counted ? 'Der erste Rekord' : 'Testturnier – zählt nicht für die Rekorde'
    if (rec) {
      const diff = rec.value - top.value
      frac = Math.min(1, top.value / rec.value)
      if (diff < 0) rest = `${better} · bisher ${rec.value}`
      else if (diff === 0) rest = top.value === 180 ? 'Rekord eingestellt – mehr geht nicht' : 'Rekord eingestellt'
      else rest = `${diff} fehlen zum Rekord`
    }
    out.push({
      kind: 'score',
      title: 'Höchste Aufnahme',
      value: String(top.value),
      who,
      players: [who],
      where: at.filter(Boolean).join(' · '),
      record: rec ? { label: 'Rekord', value: String(rec.value), who: rec.who } : null,
      frac,
      rest,
      beaten: !rec || top.value > rec.value,
    })
  }

  add('matchAvg', 'Bester Spiel-Ø')
  add('leg', 'Kürzestes Leg', true)

  // 180er: alle zusammen gegen das Turnier mit den meisten
  const total = count180(tv)
  if (total > 0) {
    const throwers = cur.rows.filter((r) => r.line.t180 > 0).sort((a, b) => b.line.t180 - a.line.t180 || a.who.name.localeCompare(b.who.name, 'de'))
    const best = others
      .filter((v) => !v.t.noStats)
      .map((v) => ({ v, n: count180(v) }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n || a.v.t.date.localeCompare(b.v.t.date))[0]
    let rest = 'Das erste Rekord-Turnier'
    let frac = 1
    if (best) {
      frac = Math.min(1, total / best.n)
      if (total > best.n) rest = counted ? `Neues Rekord-Turnier · bisher ${best.n}` : `Mehr als beim Rekord-Turnier · bisher ${best.n}`
      else if (total === best.n) rest = 'So viele wie beim Rekord-Turnier'
      else rest = `noch ${best.n - total} bis zum Rekord-Turnier`
    }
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
      record: best ? { label: 'Rekord-Turnier', value: String(best.n), who: best.v.t.name } : null,
      frac,
      rest,
      beaten: !best || total > best.n,
    })
  }
  return { all, before, counted, today: out }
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

// ---------------------------------------------------------------------------
// Neuer Rekord: große Einblendung, sobald ein Rekord aller Zeiten fällt

export type LiveRecordKind = 'finish' | 'matchAvg' | 'leg'
export const LIVE_RECORDS: LiveRecordKind[] = ['finish', 'matchAvg', 'leg']
const LIVE_TITLES: Record<LiveRecordKind, string> = { finish: 'Höchstes Finish aller Zeiten', matchAvg: 'Bester Spiel-Ø aller Zeiten', leg: 'Kürzestes Leg aller Zeiten' }

export interface RecordShow {
  id: string
  kind: LiveRecordKind
  title: string
  value: string
  who: string
  players: string[]
  /** Checkout-Darts, z. B. „T20 · T17 · Bull“ */
  route: string
  /** „Board 2 · Gruppe B · gegen Ole & Paula“ */
  where: string
  before: { value: string; who: string; players: string[]; when: string } | null
}

export type RecordMarks = Partial<Record<LiveRecordKind, number>>

/** Die aktuellen Bestwerte, an denen neue Rekorde gemessen werden */
export function recordMarks(s: TvStats, tv: TournamentView): RecordMarks {
  const out: RecordMarks = {}
  for (const k of LIVE_RECORDS) {
    if (k === 'leg' && s.all.records.leg.start !== tv.t.settings.match.startScore) continue
    const e = s.all.records[k].entries[0]
    if (e) out[k] = e.value
  }
  return out
}

/**
 * Rekorde, die seit dem letzten Stand gefallen sind. Nur in Turnieren, die zählen,
 * und nur wenn es schon einen Rekord gab – sonst wäre im ersten Turnier jeder Wurf einer.
 */
export function newRecords(marks: RecordMarks, s: TvStats, tv: TournamentView): RecordShow[] {
  if (!s.counted) return []
  const out: RecordShow[] = []
  const now = recordMarks(s, tv)
  for (const k of LIVE_RECORDS) {
    const old = marks[k]
    const value = now[k]
    if (old === undefined || value === undefined) continue
    if (k === 'leg' ? value >= old : value <= old) continue
    const board = s.all.records[k]
    const e = board.entries[0]
    if (!e?.moment || e.moment.tid !== tv.t.id) continue
    const m = tv.byId[e.moment.mid]
    let route = ''
    if (k === 'finish' && m?.view) {
      const v = m.view.legs
        .flatMap((l) => l.visits)
        .filter((x) => x.c && x.pts === e.value)
        .pop()
      if (v?.ds?.length) route = v.ds.map(dartLabel).join(' · ')
    }
    const b = m?.state?.board
    const prev = board.entries[1]
    out.push({
      id: `rec:${k}:${e.moment.mid}:${e.value}`,
      kind: k,
      title: LIVE_TITLES[k],
      value: recordValue(k, e.value),
      who: e.who.name,
      players: e.who.players,
      route,
      where: [b && tv.boards.count > 1 ? `Board ${b}` : '', e.moment.stage, e.moment.vs ? `gegen ${e.moment.vs}` : ''].filter(Boolean).join(' · '),
      before: prev ? { value: recordValue(k, prev.value), who: prev.who.name, players: prev.who.players, when: prev.moment ? `${prev.moment.tournament}, ${prev.moment.stage}` : '' } : null,
    })
  }
  return out
}

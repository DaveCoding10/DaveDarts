import { average, emptyLine, mergeLines, type StatLine } from '../domain/stats'
import { nameKey, tournamentStats, type TournamentView } from '../domain/tournament'
import type { ID, RosterPlayer, Tournament } from '../domain/types'
import { knownPlayers } from './draw'
import { fmt2 } from './format'
import { stageLabel } from './overview'

// ---------------------------------------------------------------------------
// Spielerliste: gespeicherte Spieler plus alle, die schon in Turnieren mitgespielt haben

export interface RosterEntry {
  id: ID
  name: string
  /** Vorschlag für die Auslosung: 1 = stärker, 2 = schwächer, 0 = ohne */
  pot: number
  photo?: string
  hidden: boolean
  /** steht schon in der Spielerliste (sonst nur aus einem Turnier bekannt) */
  saved?: RosterPlayer
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de')

/**
 * Alle Spieler: die gespeicherten und alle aus früheren Turnieren, einmal pro Name.
 * Wer nur aus einem Turnier bekannt ist, wird beim ersten Ändern (Foto, Lostopf …) gespeichert.
 */
export function buildRoster(saved: RosterPlayer[], tournaments: Tournament[]): RosterEntry[] {
  const known = knownPlayers(tournaments)
  const knownPot = new Map<string, number>()
  for (const k of known) {
    if (k.pot) {
      knownPot.set(k.id, k.pot)
      knownPot.set(nameKey(k.name), k.pot)
    }
  }
  const out = new Map<ID, RosterEntry>()
  const keys = new Set<string>()
  for (const p of saved) {
    const key = nameKey(p.name)
    out.set(p.id, {
      id: p.id,
      name: p.name,
      pot: p.pot ?? knownPot.get(p.id) ?? knownPot.get(key) ?? 0,
      photo: p.photo || undefined,
      hidden: !!p.hidden,
      saved: p,
    })
    keys.add(key)
  }
  for (const k of known) {
    if (out.has(k.id) || keys.has(nameKey(k.name))) continue
    out.set(k.id, { id: k.id, name: k.name, pot: k.pot ?? 0, hidden: false })
    keys.add(nameKey(k.name))
  }
  return [...out.values()].sort(byName)
}

/** Der Spieler, wie er gespeichert wird – mit den Änderungen. */
export function toSaved(e: RosterEntry, changes: Partial<RosterPlayer>, now = Date.now()): RosterPlayer {
  const base: RosterPlayer = e.saved ?? { id: e.id, name: e.name, pot: e.pot, createdAt: now, updatedAt: now }
  const next: RosterPlayer = { ...base, ...changes, updatedAt: now }
  // leere Werte nicht mitspeichern
  if (!next.photo) delete next.photo
  if (!next.hidden) delete next.hidden
  return next
}

/** Gibt es den Namen schon? (Groß-/Kleinschreibung und Leerzeichen egal) */
export function findByName(roster: RosterEntry[], name: string, exceptId?: ID): RosterEntry | undefined {
  const k = nameKey(name)
  return k ? roster.find((e) => e.id !== exceptId && nameKey(e.name) === k) : undefined
}

export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ')

// ---------------------------------------------------------------------------
// Fotos: für jeden Namen, unter dem ein Spieler in einem Turnier steht

/**
 * Foto je Name (nameKey). Auch alte Turniere, in denen ein Spieler noch anders hieß,
 * finden sein Foto über die gemeinsame ID.
 */
export function photoIndex(saved: RosterPlayer[], tournaments: Tournament[]): Map<string, string> {
  const byId = new Map<ID, string>()
  const index = new Map<string, string>()
  for (const p of saved) {
    if (!p.photo) continue
    byId.set(p.id, p.photo)
    index.set(nameKey(p.name), p.photo)
  }
  for (const t of tournaments)
    for (const p of t.players) {
      const photo = byId.get(p.id)
      const k = nameKey(p.name)
      if (photo && !index.has(k)) index.set(k, photo)
    }
  return index
}

// ---------------------------------------------------------------------------
// Statistik und Turniere je Spieler

export interface HistoryItem {
  tid: ID
  name: string
  date: string
  team: boolean
  partner: string
  result: string
  win: boolean
  running: boolean
  /** Statistik in diesem Turnier */
  line: StatLine
  /** Testturnier: zählt nicht für die Statistiken */
  test: boolean
}

export interface PlayerSummary {
  tournaments: number
  titles: number
  line: StatLine
  history: HistoryItem[]
}

function resultOf(tv: TournamentView, partId: ID): string {
  const place = tv.placements.find((p) => p.participantId === partId)
  if (tv.finished && place) return place.rank === 1 ? 'Turniersieg' : place.rank === 2 ? 'Finale' : `Platz ${place.rank}`
  const out = tv.matches.filter((m) => (m.plan.stage === 'ko' || m.plan.stage === 'third') && m.loser === partId).at(-1)
  if (out) return stageLabel(out, tv.t)
  if (!tv.finished) return tv.done ? 'läuft' : 'geplant'
  return tv.t.settings.format === 'groups' ? 'Gruppenphase' : 'dabei'
}

/** Zusammenfassung je Spieler der Liste (Schlüssel: ID in der Liste). */
export function playerSummaries(views: TournamentView[], roster: RosterEntry[]): Record<ID, PlayerSummary> {
  const ids = new Set(roster.map((e) => e.id))
  const keys = new Map(roster.map((e) => [nameKey(e.name), e.id]))
  const out: Record<ID, PlayerSummary> = {}
  for (const e of roster) out[e.id] = { tournaments: 0, titles: 0, line: emptyLine(e.id, e.name), history: [] }

  for (const tv of views) {
    const t = tv.t
    const lines = Object.fromEntries(tournamentStats(tv, 'player').map((l) => [l.key, l]))
    const names = Object.fromEntries(t.players.map((p) => [p.id, p.name]))
    for (const p of t.players) {
      const rid = ids.has(p.id) ? p.id : keys.get(nameKey(p.name))
      if (!rid) continue
      const sum = out[rid]
      const part = t.participants.find((x) => x.playerIds.includes(p.id))
      sum.tournaments++
      // Testturniere stehen in der Liste, zählen aber nicht für die Werte
      if (lines[p.id] && !t.noStats) mergeLines(sum.line, lines[p.id])
      const result = part ? resultOf(tv, part.id) : 'dabei'
      const win = tv.finished && !!part && tv.champion === part.id
      if (win) sum.titles++
      sum.history.push({
        tid: t.id,
        name: t.name,
        date: t.date,
        team: t.mode === 'team',
        partner: part ? part.playerIds.filter((id) => id !== p.id).map((id) => names[id] ?? '?').join(' & ') : '',
        result,
        win,
        running: !tv.finished && tv.done > 0,
        line: lines[p.id] ?? emptyLine(p.id, p.name),
        test: !!t.noStats,
      })
    }
  }
  for (const s of Object.values(out)) s.history.sort((a, b) => b.date.localeCompare(a.date))
  return out
}

/** Kurzzeile auf der Spielerkarte, z. B. „Ø 62,15 · 5 Turn.“ */
export function cardLine(s: PlayerSummary | undefined): string {
  if (!s || !s.tournaments) return 'Neu dabei'
  const n = `${s.tournaments} Turn.`
  return s.line.darts ? `Ø ${fmt2(average(s.line))} · ${n}` : n
}

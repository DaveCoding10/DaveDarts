import { createTournament, koQualify, makeTeams, matchSettingsFor, nameKey, uid } from '../domain/tournament'
import type { ID, Participant, Player, Tournament, TournamentMode, TournamentSettings } from '../domain/types'

// ---------------------------------------------------------------------------
// Bekannte Spieler aus früheren Turnieren

export interface KnownPlayer extends Player {
  /** Topf beim letzten Turnier (1 = stärker, 2 = schwächer) */
  pot?: number
}

/**
 * Alle Spieler, die schon einmal mitgespielt haben – einmal pro Name.
 * Die ID und der Topf stammen aus dem jüngsten Turnier, damit ein Spieler
 * über alle Turniere dieselbe ID behält.
 */
export function knownPlayers(tournaments: Tournament[]): KnownPlayer[] {
  const byKey = new Map<string, KnownPlayer>()
  const newest = [...tournaments].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  for (const t of newest)
    for (const p of t.players) {
      const k = nameKey(p.name)
      if (k && !byKey.has(k)) byKey.set(k, { id: p.id, name: p.name.trim(), ...(p.pot ? { pot: p.pot } : {}) })
    }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

/** Neuer Spieler mit eindeutiger ID */
export const newPlayer = (name: string): Player => ({ id: 'p-' + uid(), name: name.trim().replace(/\s+/g, ' ') })

// ---------------------------------------------------------------------------
// Lostöpfe

export interface Pots {
  /** Spieler-IDs je Topf. Ein Topf: alle zusammen. Zwei Töpfe: [stärker, schwächer]. */
  pots: ID[][]
}

// Feste Teams: zwei Spieler, die schon zusammen spielen. Sie werden nicht zugelost,
// sondern liegen als ein Los im (ersten) Topf – so landet ihr Team trotzdem per Los in einer Gruppe.

const FIXED = 'fest:'

/** Los für ein festes Team */
export const fixedLot = (pair: [ID, ID]): ID => FIXED + pair[0] + '+' + pair[1]
export const isFixedLot = (id: ID) => id.startsWith(FIXED)
/** Spieler hinter einem Los (ein festes Team sind zwei) */
export const lotMembers = (id: ID): ID[] => (isFixedLot(id) ? id.slice(FIXED.length).split('+') : [id])

/** Nur feste Teams, deren beide Spieler dabei sind, und jeder Spieler höchstens einmal */
export function cleanFixed(fixed: [ID, ID][] | undefined, picked: ID[]): [ID, ID][] {
  const ok = new Set(picked)
  const used = new Set<ID>()
  const out: [ID, ID][] = []
  for (const [a, b] of fixed ?? []) {
    if (a === b || !ok.has(a) || !ok.has(b) || used.has(a) || used.has(b)) continue
    used.add(a)
    used.add(b)
    out.push([a, b])
  }
  return out
}

/** Lostöpfe für die Auslosung: die festen Teams kommen als eigene Lose in den ersten Topf. */
export function drawPots(pots: ID[][], fixed: [ID, ID][]): ID[][] {
  if (!fixed.length) return pots
  return pots.map((pot, i) => (i === 0 ? [...pot, ...fixed.map(fixedLot)] : pot))
}

const isDrawn = (lot: ID, drawn: ID[]) => drawn.includes(lotMembers(lot)[0])

/** Aus welchem Topf das nächste Los kommt. -1 = alle Lose sind gezogen. */
export function potForNext(pots: ID[][], drawn: ID[], mode: TournamentMode): number {
  const left = pots.map((pot) => pot.filter((id) => !isDrawn(id, drawn)))
  if (left.every((l) => l.length === 0)) return -1
  if (mode === 'team' && pots.length === 2) {
    // Erst einer aus Topf 1, dann sein Partner aus Topf 2 – im Wechsel
    const want = drawn.length % 2
    return left[want].length ? want : 1 - want
  }
  return left.findIndex((l) => l.length > 0)
}

export function remainingIn(pots: ID[][], pot: number, drawn: ID[]): ID[] {
  return (pots[pot] ?? []).filter((id) => !isDrawn(id, drawn))
}

/** Lose, die als Nächstes gezogen werden können: ein festes Team nur, wenn ein neues Team beginnt. */
export function candidates(pots: ID[][], drawn: ID[], mode: TournamentMode): ID[] {
  const pot = potForNext(pots, drawn, mode)
  if (pot < 0) return []
  const left = remainingIn(pots, pot, drawn)
  if (mode !== 'team' || drawn.length % 2 === 0) return left
  const single = left.filter((id) => !isFixedLot(id))
  return single.length ? single : left
}

/** Zieht ein Los aus dem passenden Topf. Gibt den neuen Stand zurück (unverändert, wenn alles gezogen ist). */
export function drawNext(pots: ID[][], drawn: ID[], mode: TournamentMode, rnd: () => number = Math.random): ID[] {
  const left = candidates(pots, drawn, mode)
  if (!left.length) return drawn
  return [...drawn, ...lotMembers(left[Math.floor(rnd() * left.length)])]
}

export function drawAll(pots: ID[][], drawn: ID[], mode: TournamentMode, rnd: () => number = Math.random): ID[] {
  let d = drawn
  for (;;) {
    const next = drawNext(pots, d, mode, rnd)
    if (next === d) return d
    d = next
  }
}

/** Was mit den Töpfen nicht passt, oder '' wenn alles gut ist. pots: nur die frei zugelosten Spieler. */
export function potProblem(pots: ID[][], mode: TournamentMode, fixedTeams = 0): string {
  const free = pots.reduce((n, p) => n + p.length, 0)
  const units = mode === 'team' ? fixedTeams + Math.ceil(free / 2) : free
  if (units < 2) return mode === 'team' ? 'Für ein Turnier braucht ihr mindestens 4 Spieler.' : 'Für ein Turnier braucht ihr mindestens 2 Spieler.'
  if (mode === 'team' && pots.length === 2 && pots[0].length !== pots[1].length) {
    return `In beiden Töpfen müssen gleich viele Spieler sein (Topf 1: ${pots[0].length}, Topf 2: ${pots[1].length}).`
  }
  if (mode === 'team' && fixedTeams > 0 && free % 2 === 1) {
    return `Neben den festen Teams braucht die Auslosung eine gerade Zahl Spieler (jetzt ${free}).`
  }
  return ''
}

/** Teilnehmer in Losreihenfolge. Bei Zweier-Teams bilden je zwei Lose ein Team (das erste aus Topf 1). */
export function participantsFromDraw(drawn: ID[], players: Player[], mode: TournamentMode): Participant[] {
  const byId = new Map(players.map((p) => [p.id, p]))
  const ps = drawn.map((id) => byId.get(id)).filter((p): p is Player => !!p)
  if (mode === 'single') return ps.map((p) => ({ id: p.id, name: p.name, playerIds: [p.id] }))
  const pairs: [Player, Player | null][] = []
  for (let i = 0; i < ps.length; i += 2) pairs.push([ps[i], ps[i + 1] ?? null])
  return makeTeams(pairs)
}

// ---------------------------------------------------------------------------
// Wohin ein Los führt

export interface DrawSlot {
  /** Startplatz ab 0 (Reihenfolge der Teilnehmer) */
  index: number
  /** z. B. „Gruppe B“, „Viertelfinale 3“ oder „Startplatz 4“ */
  target: string
  /** Gruppen-Index bzw. Spiel der ersten K.O.-Runde, zum Gruppieren der Anzeige */
  bucket: number
  /** Freilos in der ersten K.O.-Runde */
  bye?: boolean
}

/** Vorschau: welcher Startplatz in welche Gruppe bzw. welches erste K.O.-Spiel kommt. */
export function drawSlots(count: number, settings: TournamentSettings): { slots: DrawSlot[]; buckets: string[] } {
  if (count < 2) return { slots: [], buckets: [] }
  const ids = Array.from({ length: count }, (_, i) => `s${i}`)
  const preview = createTournament(
    {
      name: '',
      date: '',
      mode: 'single',
      players: [],
      participants: ids.map((id) => ({ id, name: id, playerIds: [] })),
      settings,
    },
    'vorschau',
    0,
  )
  if (settings.format === 'groups') {
    const buckets = preview.groups.map((g) => g.name)
    const slots = ids.map((id, index) => {
      const bucket = preview.groups.findIndex((g) => g.participantIds.includes(id))
      return { index, target: buckets[bucket], bucket }
    })
    return { slots, buckets }
  }
  if (settings.format === 'ko') {
    const first = preview.plan.filter((m) => m.stage === 'ko' && m.round === 0).sort((a, b) => a.index - b.index)
    const entry = (s: (typeof first)[number]['a']) => (s.kind === 'entry' ? s.participantId : undefined)
    const slots = ids.map((id, index) => {
      const bucket = first.findIndex((m) => entry(m.a) === id || entry(m.b) === id)
      const m = first[bucket]
      const bye = !!m && (entry(m.a) === null || entry(m.b) === null)
      return { index, target: m ? m.label : '', bucket, bye }
    })
    return { slots, buckets: first.map((m) => m.label) }
  }
  return { slots: ids.map((_, index) => ({ index, target: `Startplatz ${index + 1}`, bucket: 0 })), buckets: ['Tabelle'] }
}

/** Anzahl echter Spiele (ohne Freilose) und Runden eines geplanten Turniers; legs = grob erwartete Legs (für die Dauer). */
export function planSummary(count: number, settings: TournamentSettings): { matches: number; groupMatches: number; koTeams: number; legs: number } {
  if (count < 2) return { matches: 0, groupMatches: 0, koTeams: 0, legs: 0 }
  const ids = Array.from({ length: count }, (_, i) => `s${i}`)
  const t = createTournament(
    { name: '', date: '', mode: 'single', players: [], participants: ids.map((id) => ({ id, name: id, playerIds: [] })), settings },
    'vorschau',
    0,
  )
  const isBye = (s: (typeof t.plan)[number]['a']) => s.kind === 'entry' && s.participantId === null
  const real = t.plan.filter((m) => !isBye(m.a) && !isBye(m.b))
  const groupMatches = real.filter((m) => m.stage === 'group' || m.stage === 'league').length
  const koTeams = settings.format === 'groups' ? koQualify(settings, t.groups.map((g) => g.participantIds.length)).size : settings.format === 'ko' ? count : 0
  // im Schnitt werden gut zwei Drittel der möglichen Legs (bzw. Sätze) gespielt
  const legs = real.reduce((sum, m) => {
    const s = matchSettingsFor(t, m)
    return sum + ((s.bestOfLegs + 2) / 2) * (s.bestOfSets > 1 ? (s.bestOfSets + 2) / 2 : 1)
  }, 0)
  return { matches: real.length, groupMatches, koTeams, legs }
}

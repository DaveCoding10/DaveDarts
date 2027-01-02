import { planBoards, type BoardPlan } from './boards'
import { replay, type MatchView } from './match'
import { addMatch, emptyLine, mergeLines, type StatLine } from './stats'
import type {
  Group,
  ID,
  MatchPlan,
  MatchSettings,
  MatchState,
  Participant,
  Player,
  Side,
  Source,
  Tournament,
  TournamentMode,
  TournamentSettings,
} from './types'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const nextPow2 = (n: number) => {
  let p = 1
  while (p < n) p *= 2
  return p
}

/** Setzreihenfolge für einen K.O.-Baum: Platz i im Baum bekommt Setzplatz order[i]. */
export function seedOrder(size: number): number[] {
  let order = [1]
  while (order.length < size) {
    const n = order.length * 2
    order = order.flatMap((s) => [s, n + 1 - s])
  }
  return order
}

export function koRoundName(matchesInRound: number): string {
  if (matchesInRound === 1) return 'Finale'
  if (matchesInRound === 2) return 'Halbfinale'
  if (matchesInRound === 4) return 'Viertelfinale'
  if (matchesInRound === 8) return 'Achtelfinale'
  return `Runde der letzten ${matchesInRound * 2}`
}

/** Schlüssel einer K.-o.-Runde für koBestOf: 'k1' = Finale, 'k2' = Halbfinale …, 'p3' = Spiel um Platz 3 */
export const koRoundKey = (matchesInRound: number | 'third') => (matchesInRound === 'third' ? 'p3' : `k${matchesInRound}`)

/** Regeln für die Spiele einer Runde: die normalen, in einer K.-o.-Runde mit eigener Länge (key null = Gruppe/Liga) */
export function roundSettings(settings: TournamentSettings, key: string | null): MatchSettings {
  const n = key ? settings.koBestOf?.[key] : undefined
  if (!n) return settings.match
  return settings.match.bestOfSets > 1 ? { ...settings.match, bestOfSets: n } : { ...settings.match, bestOfLegs: n }
}

/** Schlüssel der Runde eines Spiels im Plan; null in Gruppe und Liga */
export function planRoundKey(plan: MatchPlan[], p: MatchPlan): string | null {
  if (p.stage === 'third') return koRoundKey('third')
  if (p.stage !== 'ko') return null
  return koRoundKey(plan.filter((x) => x.stage === 'ko' && x.round === p.round).length)
}

/** Regeln eines Spiels – in den K.-o.-Runden ggf. mit eigener Länge */
export const matchSettingsFor = (t: Tournament, p: MatchPlan): MatchSettings => roundSettings(t.settings, planRoundKey(t.plan, p))

/** Die K.-o.-Runden in Spielreihenfolge (… Halbfinale, Spiel um Platz 3, Finale) für die Längen-Einstellung */
export function koRoundList(size: number, thirdPlace: boolean): { key: string; name: string }[] {
  const out: { key: string; name: string }[] = []
  for (let n = Math.max(1, size / 2); n >= 1; n /= 2) {
    if (n === 1 && thirdPlace && size >= 4) out.push({ key: koRoundKey('third'), name: 'Spiel um Platz 3' })
    out.push({ key: koRoundKey(n), name: koRoundName(n) })
  }
  return out
}

const BYE: Source = { kind: 'entry', participantId: null }

export function buildKO(entries: Source[], thirdPlace: boolean): MatchPlan[] {
  const size = Math.max(2, nextPow2(entries.length))
  const slots = seedOrder(size).map((seed) => (seed <= entries.length ? entries[seed - 1] : BYE))
  const rounds = Math.log2(size)
  const plans: MatchPlan[] = []
  let prev: MatchPlan[] = []
  for (let r = 0; r < rounds; r++) {
    const count = size / 2 ** (r + 1)
    const name = koRoundName(count)
    const cur: MatchPlan[] = []
    for (let i = 0; i < count; i++) {
      cur.push({
        id: `ko${r}-${i}`,
        stage: 'ko',
        round: r,
        index: i,
        label: count === 1 ? name : `${name} ${i + 1}`,
        a: r === 0 ? slots[2 * i] : { kind: 'winner', matchId: prev[2 * i].id },
        b: r === 0 ? slots[2 * i + 1] : { kind: 'winner', matchId: prev[2 * i + 1].id },
      })
    }
    plans.push(...cur)
    prev = cur
  }
  if (thirdPlace && size >= 4) {
    const semis = plans.filter((p) => p.round === rounds - 2)
    plans.push({
      id: 'third',
      stage: 'third',
      round: rounds - 1,
      index: 1,
      label: 'Spiel um Platz 3',
      a: { kind: 'loser', matchId: semis[0].id },
      b: { kind: 'loser', matchId: semis[1].id },
    })
  }
  return plans
}

/** Jeder gegen jeden (Rundenturnier, Kreis-Methode). */
export function roundRobin(ids: ID[]): [ID, ID][][] {
  const list: (ID | null)[] = [...ids]
  if (list.length % 2) list.push(null)
  const n = list.length
  const rounds: [ID, ID][][] = []
  for (let r = 0; r < n - 1; r++) {
    const pairs: [ID, ID][] = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]
      const b = list[n - 1 - i]
      if (a && b) pairs.push(r % 2 && i === 0 ? [b, a] : [a, b])
    }
    rounds.push(pairs)
    list.splice(1, 0, list.pop()!)
  }
  return rounds
}

export const groupLetter = (i: number) => String.fromCharCode(65 + i)

/**
 * Wer nach der Gruppenphase weiterkommt: die ersten perGroup jeder Gruppe und dazu
 * die extra besten Platzierten dahinter (z. B. die 2 besten Gruppendritten).
 * Mit koSize ergibt sich das aus der Größe der K.-o.-Runde, bei alten Turnieren aus qualifiersPerGroup.
 */
export function koQualify(settings: TournamentSettings, groupSizes: number[]): { perGroup: number; extra: number; size: number } {
  const sizes = groupSizes.length ? groupSizes : [0]
  const g = sizes.length
  const minSize = Math.min(...sizes)
  if (settings.koSize) {
    const total = sizes.reduce((a, b) => a + b, 0)
    const size = Math.min(settings.koSize, total)
    const perGroup = Math.min(Math.floor(size / g), minSize)
    const extra = Math.min(size - perGroup * g, sizes.filter((n) => n > perGroup).length)
    return { perGroup, extra, size: perGroup * g + extra }
  }
  const q = Math.max(1, Math.min(settings.qualifiersPerGroup, minSize))
  return { perGroup: q, extra: 0, size: q * g }
}

const PLACE = ['Zweite', 'Dritte', 'Vierte', 'Fünfte', 'Sechste', 'Siebte', 'Achte']
/** Platz als Wort: weak „der beste Dritte“, plural „die besten Dritten“, strong „Bester Dritter“ */
function placeName(rank: number, form: 'weak' | 'plural' | 'strong'): string {
  if (rank === 1) return 'Gruppensieger'
  const stem = PLACE[rank - 2]
  if (!stem) return `${rank}. Platz`
  return form === 'weak' ? stem : form === 'plural' ? `${stem}n` : `${stem}r`
}

/** „die ersten 2 jeder Gruppe und die 2 besten Dritten“ – für Hinweise und den Ablauf */
export function qualifyRule(perGroup: number, extra: number, groupCount: number): string {
  const head =
    perGroup === 0 ? '' : perGroup === 1 ? (groupCount === 1 ? 'der Gruppensieger' : `die ${groupCount === 2 ? 'beiden' : groupCount} Gruppensieger`) : `die ersten ${perGroup} jeder Gruppe`
  if (!extra) return head
  const rank = perGroup + 1
  const tail = extra === 1 ? `der beste ${placeName(rank, 'weak')}` : `die ${extra} besten ${placeName(rank, 'plural')}`
  return head ? `${head} und ${tail}` : tail
}

/** „Bester Dritter“, „Zweitbester Gruppensieger“ – Platzhalter in der K.-o.-Runde */
export function bestSlotName(rank: number, nth: number): string {
  const ord = ['Bester', 'Zweitbester', 'Drittbester', 'Viertbester', 'Fünftbester', 'Sechstbester', 'Siebtbester', 'Achtbester'][nth - 1] ?? `${nth}.-bester`
  return `${ord} ${placeName(rank, 'strong')}`
}

/**
 * Die Platzierten auf Platz `rank` aller Gruppen, die besten zuerst. Verglichen wird je Spiel
 * (Gruppen können verschieden groß sein): Punkte, Leg-Differenz, gewonnene Legs, dann der Average.
 */
export function bestOfRank(t: Tournament, standings: Record<ID, StandingRow[]>, rank: number): StandingRow[] {
  const per = (n: number, r: StandingRow) => (r.played ? n / r.played : 0)
  return t.groups
    .map((g) => standings[g.id]?.[rank - 1])
    .filter((r): r is StandingRow => !!r)
    .sort(
      (x, y) =>
        per(y.points, y) - per(x.points, x) ||
        per(y.legsFor - y.legsAgainst, y) - per(x.legsFor - x.legsAgainst, x) ||
        per(y.legsFor, y) - per(x.legsFor, x) ||
        y.avg - x.avg,
    )
}

export interface KoSlot {
  pid: ID | null
  /** nur Plätze derselben Stufe werden getauscht (z. B. zwei Gruppenzweite) */
  tier: string
}

/**
 * Vermeidet in der ersten K.-o.-Runde Spiele zweier Teams aus derselben Gruppe:
 * tauscht dazu Plätze derselben Stufe zwischen zwei Spielen, wenn danach beide passen.
 */
export function avoidSameGroup(pairs: [KoSlot, KoSlot][], groupOf: (pid: ID) => ID | undefined): void {
  const clash = (x: KoSlot, y: KoSlot) => !!x.pid && !!y.pid && groupOf(x.pid) !== undefined && groupOf(x.pid) === groupOf(y.pid)
  for (let pass = 0; pass < 3; pass++) {
    let changed = false
    for (let i = 0; i < pairs.length; i++) {
      const m = pairs[i]
      if (!clash(m[0], m[1])) continue
      search: for (const side of [1, 0] as const) {
        const other = m[1 - side]
        for (let j = 0; j < pairs.length; j++) {
          if (j === i) continue
          const n = pairs[j]
          for (const s2 of [1, 0] as const) {
            if (n[s2].tier !== m[side].tier) continue
            if (clash(other, n[s2]) || clash(n[1 - s2], m[side])) continue
            const tmp = m[side]
            m[side] = n[s2]
            n[s2] = tmp
            changed = true
            break search
          }
        }
      }
    }
    if (!changed) break
  }
}

export interface NewTournament {
  name: string
  date: string
  mode: TournamentMode
  players: Player[]
  /** Teilnehmer in ausgeloster Reihenfolge */
  participants: Participant[]
  settings: TournamentSettings
  /** Testturnier: zählt nicht für die Statistiken über alle Turniere */
  noStats?: boolean
}

export function createTournament(input: NewTournament, id = uid(), now = Date.now()): Tournament {
  const { settings, participants } = input
  const ids = participants.map((p) => p.id)
  let groups: Group[] = []
  let plan: MatchPlan[] = []

  if (settings.format === 'ko') {
    plan = buildKO(ids.map((pid) => ({ kind: 'entry', participantId: pid })), settings.thirdPlace)
  } else if (settings.format === 'league') {
    groups = [{ id: 'liga', name: 'Tabelle', participantIds: ids }]
    plan = roundRobin(ids).flatMap((pairs, r) =>
      pairs.map(([a, b], i) => ({
        id: `l${r}-${i}`,
        stage: 'league' as const,
        round: r,
        index: i,
        groupId: 'liga',
        label: `Spieltag ${r + 1}`,
        a: { kind: 'entry' as const, participantId: a },
        b: { kind: 'entry' as const, participantId: b },
      })),
    )
  } else {
    const g = Math.max(1, Math.min(settings.groupCount, Math.floor(ids.length / 2)))
    groups = Array.from({ length: g }, (_, i) => ({ id: `g${i}`, name: `Gruppe ${groupLetter(i)}`, participantIds: [] as ID[] }))
    ids.forEach((pid, i) => groups[i % g].participantIds.push(pid))
    for (const [gi, grp] of groups.entries()) {
      roundRobin(grp.participantIds).forEach((pairs, r) =>
        pairs.forEach(([a, b], i) =>
          plan.push({
            id: `g${gi}-${r}-${i}`,
            stage: 'group',
            round: r,
            index: i,
            groupId: grp.id,
            label: `${grp.name} · Spieltag ${r + 1}`,
            a: { kind: 'entry', participantId: a },
            b: { kind: 'entry', participantId: b },
          }),
        ),
      )
    }
    const { perGroup, extra } = koQualify(settings, groups.map((x) => x.participantIds.length))
    const entries: Source[] = []
    for (let rank = 1; rank <= perGroup; rank++) for (const grp of groups) entries.push({ kind: 'group', groupId: grp.id, rank })
    for (let nth = 1; nth <= extra; nth++) entries.push({ kind: 'best', rank: perGroup + 1, nth })
    plan.push(...buildKO(entries, settings.thirdPlace))
  }

  return {
    id,
    name: input.name.trim() || 'Turnier',
    date: input.date,
    mode: input.mode,
    players: input.players,
    participants: input.participants,
    settings,
    groups,
    plan,
    ...(input.noStats ? { noStats: true } : {}),
    createdAt: now,
    updatedAt: now,
  }
}

// ---------------------------------------------------------------------------
// Auswertung eines Turniers

export type MatchStatus = 'waiting' | 'bye' | 'ready' | 'live' | 'done'

export interface ResolvedMatch {
  plan: MatchPlan
  /** Teilnehmer-ID; undefined = steht noch nicht fest; null = Freilos */
  a: ID | null | undefined
  b: ID | null | undefined
  state: MatchState | undefined
  /** Regeln dieses Spiels (in K.-o.-Runden ggf. mit eigener Länge) */
  settings: MatchSettings
  view: MatchView | null
  status: MatchStatus
  winner: ID | null | undefined
  loser: ID | null | undefined
}

export interface StandingRow {
  participantId: ID
  played: number
  won: number
  lost: number
  legsFor: number
  legsAgainst: number
  points: number
  avg: number
}

export interface TournamentView {
  t: Tournament
  matches: ResolvedMatch[]
  byId: Record<ID, ResolvedMatch>
  standings: Record<ID, StandingRow[]>
  groupComplete: Record<ID, boolean>
  finished: boolean
  champion: ID | null
  placements: { rank: number; participantId: ID }[]
  done: number
  total: number
  /** Verteilung der Spiele auf die Dartscheiben */
  boards: BoardPlan
}

export function participantMap(t: Tournament): Record<ID, Participant> {
  return Object.fromEntries(t.participants.map((p) => [p.id, p]))
}

/** Wurfreihenfolge eines Teams im Spiel: die gespeicherte, wenn sie zu den Spielern passt. */
export function throwOrder(playerIds: ID[], order: ID[] | undefined): ID[] {
  if (!order || order.length !== playerIds.length || !playerIds.every((id) => order.includes(id))) return playerIds
  return order
}

export function deriveTournament(t: Tournament, states: Record<ID, MatchState>): TournamentView {
  const parts = participantMap(t)
  const byId: Record<ID, ResolvedMatch> = {}
  const standings: Record<ID, StandingRow[]> = {}
  const groupComplete: Record<ID, boolean> = {}

  const groupMatches = (gid: ID) => t.plan.filter((p) => p.groupId === gid).map((p) => resolve(p.id))

  const computeStandings = (gid: ID): StandingRow[] => {
    if (standings[gid]) return standings[gid]
    const grp = t.groups.find((g) => g.id === gid)
    const rows: Record<ID, StandingRow & { pts: number; darts: number }> = {}
    for (const pid of grp?.participantIds ?? []) {
      rows[pid] = { participantId: pid, played: 0, won: 0, lost: 0, legsFor: 0, legsAgainst: 0, points: 0, avg: 0, pts: 0, darts: 0 }
    }
    const ms = groupMatches(gid)
    for (const m of ms) {
      if (!m.view || !m.a || !m.b) continue
      const sides = [m.a, m.b] as const
      for (const s of [0, 1] as Side[]) {
        const row = rows[sides[s]]
        if (!row) continue
        for (const leg of m.view.legs)
          for (const v of leg.visits)
            if (v.s === s) {
              row.pts += v.pts
              row.darts += v.d
            }
        if (m.status !== 'done') continue
        row.played++
        row.legsFor += m.view.legsWonTotal[s]
        row.legsAgainst += m.view.legsWonTotal[(1 - s) as Side]
        if (m.view.winner === s) {
          row.won++
          row.points += 2
        } else row.lost++
      }
    }
    const list = Object.values(rows).map(({ pts, darts, ...r }) => ({ ...r, avg: darts ? (pts / darts) * 3 : 0 }))
    list.sort(
      (x, y) =>
        y.points - x.points ||
        y.legsFor - y.legsAgainst - (x.legsFor - x.legsAgainst) ||
        y.legsFor - x.legsFor ||
        y.avg - x.avg ||
        (parts[x.participantId]?.name ?? '').localeCompare(parts[y.participantId]?.name ?? ''),
    )
    standings[gid] = list
    groupComplete[gid] = ms.every((m) => m.status === 'done' || m.status === 'bye')
    return list
  }

  const sourceValue = (src: Source): ID | null | undefined => {
    if (src.kind === 'entry') return src.participantId
    if (src.kind === 'winner') return resolve(src.matchId).winner
    if (src.kind === 'loser') return resolve(src.matchId).loser
    if (src.kind === 'best') return undefined
    const rows = computeStandings(src.groupId)
    if (!groupComplete[src.groupId]) return undefined
    return rows[src.rank - 1]?.participantId ?? null
  }

  // Mit „besten Dritten“ o. Ä. steht die erste K.-o.-Runde erst fest, wenn alle Gruppen fertig sind.
  // Dann wird sie auf einmal besetzt – und Spiele zweier Teams aus derselben Gruppe werden vermieden.
  const withBest = t.plan.some((p) => p.a.kind === 'best' || p.b.kind === 'best')
  let firstKo: Record<string, ID | null> | null | undefined
  const firstKoRound = (): Record<string, ID | null> | null => {
    if (firstKo !== undefined) return firstKo
    for (const g of t.groups) computeStandings(g.id)
    if (!t.groups.every((g) => groupComplete[g.id])) return (firstKo = null)
    const plans = t.plan.filter((p) => p.stage === 'ko' && p.round === 0)
    const best: Record<number, StandingRow[]> = {}
    const slot = (src: Source): KoSlot => {
      if (src.kind === 'group') return { pid: standings[src.groupId]?.[src.rank - 1]?.participantId ?? null, tier: `p${src.rank}` }
      if (src.kind === 'best') return { pid: (best[src.rank] ??= bestOfRank(t, standings, src.rank))[src.nth - 1]?.participantId ?? null, tier: `b${src.rank}` }
      return { pid: src.kind === 'entry' ? src.participantId : null, tier: 'x' }
    }
    const pairs = plans.map((p): [KoSlot, KoSlot] => [slot(p.a), slot(p.b)])
    const groupOf: Record<ID, ID> = {}
    for (const g of t.groups) for (const pid of g.participantIds) groupOf[pid] = g.id
    avoidSameGroup(pairs, (pid) => groupOf[pid])
    firstKo = {}
    plans.forEach((p, i) => {
      firstKo![`${p.id}:a`] = pairs[i][0].pid
      firstKo![`${p.id}:b`] = pairs[i][1].pid
    })
    return firstKo
  }
  const slotValue = (plan: MatchPlan, side: 'a' | 'b'): ID | null | undefined => {
    const src = plan[side]
    if (withBest && plan.stage === 'ko' && plan.round === 0 && (src.kind === 'group' || src.kind === 'best')) return firstKoRound()?.[`${plan.id}:${side}`]
    return sourceValue(src)
  }

  function resolve(id: ID): ResolvedMatch {
    if (byId[id]) return byId[id]
    const plan = t.plan.find((p) => p.id === id)!
    const a = slotValue(plan, 'a')
    const b = slotValue(plan, 'b')
    const raw = states[id]
    // Dokumente können unvollständig sein (z. B. nur eine Board-Zuordnung)
    const state: MatchState | undefined = raw && { ...raw, id, tid: t.id, startSide: raw.startSide ?? null, visits: raw.visits ?? [] }
    const settings = matchSettingsFor(t, plan)
    const rm: ResolvedMatch = { plan, a, b, state, settings, view: null, status: 'waiting', winner: undefined, loser: undefined }
    if (a === null || b === null) {
      if (a === undefined || b === undefined) rm.status = 'waiting'
      else {
        rm.status = 'bye'
        rm.winner = a ?? b ?? null
        rm.loser = null
      }
    } else if (a !== undefined && b !== undefined) {
      const view = replay(settings, state?.startSide ?? null, state?.visits ?? [], [
        throwOrder(parts[a]?.playerIds ?? [], state?.order?.[0]),
        throwOrder(parts[b]?.playerIds ?? [], state?.order?.[1]),
      ])
      rm.view = view
      if (view.finished && view.winner !== null) {
        rm.status = 'done'
        rm.winner = view.winner === 0 ? a : b
        rm.loser = view.winner === 0 ? b : a
      } else if (state && (state.startSide !== null || state.visits.length)) rm.status = 'live'
      else rm.status = 'ready'
    }
    byId[id] = rm
    return rm
  }

  const matches = t.plan.map((p) => resolve(p.id))
  for (const g of t.groups) computeStandings(g.id)

  let finished = false
  let champion: ID | null = null
  const placements: { rank: number; participantId: ID }[] = []
  if (t.settings.format === 'league') {
    finished = matches.length > 0 && matches.every((m) => m.status === 'done' || m.status === 'bye')
    if (finished) {
      standings.liga.forEach((r, i) => placements.push({ rank: i + 1, participantId: r.participantId }))
      champion = standings.liga[0]?.participantId ?? null
    }
  } else {
    const ko = matches.filter((m) => m.plan.stage === 'ko')
    const maxRound = Math.max(...ko.map((m) => m.plan.round))
    const final = ko.find((m) => m.plan.round === maxRound)
    const third = matches.find((m) => m.plan.stage === 'third')
    const finalDone = !!final && (final.status === 'done' || final.status === 'bye')
    const thirdDone = !third || third.status === 'done' || third.status === 'bye'
    finished = finalDone && thirdDone
    if (finalDone && final.winner) {
      champion = final.winner
      placements.push({ rank: 1, participantId: final.winner })
      if (final.loser) placements.push({ rank: 2, participantId: final.loser })
      if (third && third.status !== 'waiting') {
        if (third.winner) placements.push({ rank: 3, participantId: third.winner })
        if (third.loser) placements.push({ rank: 4, participantId: third.loser })
      } else {
        for (const s of ko.filter((m) => m.plan.round === maxRound - 1)) if (s.loser) placements.push({ rank: 3, participantId: s.loser })
      }
    }
  }

  const playable = matches.filter((m) => m.status !== 'bye')
  return {
    t,
    matches,
    byId,
    standings,
    groupComplete,
    finished,
    champion,
    placements,
    done: playable.filter((m) => m.status === 'done').length,
    total: playable.length,
    boards: planBoards(t, matches),
  }
}

/** Kann ein beendetes Spiel noch korrigiert werden? (Folgespiel noch nicht begonnen) */
export function canReopen(tv: TournamentView, matchId: ID): boolean {
  const m = tv.byId[matchId]
  if (!m) return false
  if (m.plan.groupId) {
    const gid = m.plan.groupId
    // Mit „besten Dritten“ hängt die ganze erste K.-o.-Runde an allen Gruppen
    const withBest = tv.t.plan.some((p) => p.a.kind === 'best' || p.b.kind === 'best')
    const dependents = tv.matches.filter((x) => [x.plan.a, x.plan.b].some((src) => (src.kind === 'group' && (src.groupId === gid || withBest)) || src.kind === 'best'))
    return dependents.every((x) => x.status !== 'live' && x.status !== 'done')
  }
  const dependents = tv.matches.filter(
    (x) =>
      ((x.plan.a.kind === 'winner' || x.plan.a.kind === 'loser') && x.plan.a.matchId === matchId) ||
      ((x.plan.b.kind === 'winner' || x.plan.b.kind === 'loser') && x.plan.b.matchId === matchId),
  )
  return dependents.every((x) => x.status !== 'live' && x.status !== 'done')
}

// ---------------------------------------------------------------------------
// Statistiken

export type StatsBy = 'player' | 'participant'

export function tournamentStats(tv: TournamentView, by: StatsBy): StatLine[] {
  const t = tv.t
  const parts = participantMap(t)
  const players = Object.fromEntries(t.players.map((p) => [p.id, p]))
  const lines: Record<string, StatLine> = {}
  if (by === 'participant') for (const p of t.participants) lines[p.id] = emptyLine(p.id, p.name)
  else for (const p of t.players) lines[p.id] = emptyLine(p.id, p.name)

  for (const m of tv.matches) {
    if (!m.view || !m.a || !m.b) continue
    const sides = [m.a, m.b]
    for (const s of [0, 1] as Side[]) {
      const part = parts[sides[s]]
      if (!part) continue
      if (by === 'participant') addMatch(lines[part.id], m.view, s, null, true)
      else for (const pid of part.playerIds) if (lines[pid] && players[pid]) addMatch(lines[pid], m.view, s, t.mode === 'team' ? pid : null, true)
    }
  }
  return Object.values(lines)
}

export const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')

/** Statistik über mehrere Turniere. Spieler werden über ihren Namen zusammengeführt. */
export function allTimeStats(views: TournamentView[], by: StatsBy): StatLine[] {
  const out: Record<string, StatLine> = {}
  for (const tv of views) {
    if (by === 'participant' && tv.t.mode !== 'team') continue
    const playerName = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
    const parts = participantMap(tv.t)
    for (const line of tournamentStats(tv, by)) {
      const key =
        by === 'player'
          ? nameKey(line.name)
          : (parts[line.key]?.playerIds ?? [])
              .map((id) => nameKey(playerName[id] ?? ''))
              .sort()
              .join(' & ')
      if (!out[key]) out[key] = emptyLine(key, line.name)
      mergeLines(out[key], line)
    }
  }
  return Object.values(out)
}

export function drawSingles(players: Player[], rnd: () => number = Math.random): Participant[] {
  return shuffle(players, rnd).map((p) => ({ id: p.id, name: p.name, playerIds: [p.id] }))
}

export function makeTeams(pairs: [Player, Player | null][]): Participant[] {
  return pairs.map(([a, b]) => ({
    id: 't-' + a.id,
    name: b ? `${a.name} & ${b.name}` : a.name,
    playerIds: b ? [a.id, b.id] : [a.id],
  }))
}

export function drawTeams(players: Player[], rnd: () => number = Math.random): Participant[] {
  const s = shuffle(players, rnd)
  const pairs: [Player, Player | null][] = []
  for (let i = 0; i < s.length; i += 2) pairs.push([s[i], s[i + 1] ?? null])
  return makeTeams(pairs)
}

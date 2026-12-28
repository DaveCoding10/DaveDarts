import { describe, expect, it } from 'vitest'
import { replay } from './match'
import { avoidSameGroup, bestSlotName, canReopen, createTournament, deriveTournament, koQualify, qualifyRule, type TournamentView } from './tournament'
import type { MatchSettings, MatchState, Participant, Side, TournamentSettings, Visit } from './types'

const M: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 1, bestOfSets: 1 }

const settings = (over: Partial<TournamentSettings> = {}): TournamentSettings => ({
  format: 'groups',
  match: M,
  thirdPlace: false,
  groupCount: 3,
  qualifiersPerGroup: 2,
  startRule: 'first',
  inputMode: 'visit',
  ...over,
})

const field = (n: number): Participant[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Team ${i}`, playerIds: [`s${i}`] }))

/** Spielt ein Spiel (1 Leg): die gewinnende Seite wirft 180, 180, 141 Checkout, die andere 60er. */
function play(tv: TournamentView, id: string, win: Side): MatchState {
  const m = tv.byId[id]
  const parts = Object.fromEntries(tv.t.participants.map((p) => [p.id, p]))
  const sides: [string[], string[]] = [parts[m.a!].playerIds, parts[m.b!].playerIds]
  const visits: Visit[] = []
  const plan = [180, 180, 141]
  let k = 0
  let view = replay(M, 0, visits, sides)
  while (!view.finished) {
    const s = view.turn!
    if (s === win) {
      const sc = plan[k++]
      visits.push({ s, p: view.currentPlayer!, pts: sc, th: sc, d: 3, dd: sc === 141 ? 1 : 0, c: sc === 141 || undefined })
    } else visits.push({ s, p: view.currentPlayer!, pts: 60, th: 60, d: 3, dd: 0 })
    view = replay(M, 0, visits, sides)
  }
  return { id, tid: tv.t.id, startSide: 0, visits, updatedAt: 0 }
}

/** Spielt alle Gruppenspiele: die niedrigere Nummer gewinnt immer */
function playGroups(t: ReturnType<typeof createTournament>, states: Record<string, MatchState>, skip = new Set<string>()) {
  let tv = deriveTournament(t, states)
  for (const m of tv.matches.filter((x) => x.plan.stage === 'group' && !skip.has(x.plan.id))) {
    const win: Side = Number(m.a!.slice(1)) < Number(m.b!.slice(1)) ? 0 : 1
    states[m.plan.id] = play(tv, m.plan.id, win)
    tv = deriveTournament(t, states)
  }
  return tv
}

const groupOfIn = (t: ReturnType<typeof createTournament>) => (pid: string) => t.groups.find((g) => g.participantIds.includes(pid))?.id

describe('K.-o.-Runde nach der Gruppenphase', () => {
  it('ermittelt aus der Größe der K.-o.-Runde, wer weiterkommt', () => {
    const s = settings()
    expect(koQualify({ ...s, koSize: 8 }, [4, 4, 4])).toEqual({ perGroup: 2, extra: 2, size: 8 })
    expect(koQualify({ ...s, koSize: 4 }, [4, 4, 4])).toEqual({ perGroup: 1, extra: 1, size: 4 })
    expect(koQualify({ ...s, koSize: 8 }, [4, 4, 4, 4])).toEqual({ perGroup: 2, extra: 0, size: 8 })
    expect(koQualify({ ...s, koSize: 8 }, [6, 6])).toEqual({ perGroup: 4, extra: 0, size: 8 })
    expect(koQualify({ ...s, koSize: 4 }, [4, 4, 4, 4, 4, 4, 4, 4])).toEqual({ perGroup: 0, extra: 4, size: 4 })
    // Zu kleine Gruppen: das Viertelfinale geht nicht auf
    expect(koQualify({ ...s, koSize: 8 }, [3, 3]).size).toBe(6)
    // Alte Turniere ohne koSize: wie bisher „Weiter pro Gruppe“
    expect(koQualify({ ...s, qualifiersPerGroup: 2 }, [4, 4, 4])).toEqual({ perGroup: 2, extra: 0, size: 6 })
  })

  it('beschreibt die Regel in Worten', () => {
    expect(qualifyRule(2, 2, 3)).toBe('die ersten 2 jeder Gruppe und die 2 besten Dritten')
    expect(qualifyRule(1, 1, 3)).toBe('die 3 Gruppensieger und der beste Zweite')
    expect(qualifyRule(1, 0, 2)).toBe('die beiden Gruppensieger')
    expect(qualifyRule(0, 4, 8)).toBe('die 4 besten Gruppensieger')
    expect(qualifyRule(2, 0, 4)).toBe('die ersten 2 jeder Gruppe')
    expect(bestSlotName(3, 1)).toBe('Bester Dritter')
    expect(bestSlotName(2, 2)).toBe('Zweitbester Zweiter')
  })

  it('Viertelfinale mit 3 Gruppen: die ersten 2 und die 2 besten Dritten, nie zwei aus derselben Gruppe', () => {
    const t = createTournament({ name: 'VF', date: '2027-01-02', mode: 'team', players: [], participants: field(12), settings: settings({ koSize: 8 }) })
    const first = t.plan.filter((p) => p.stage === 'ko' && p.round === 0)
    expect(first).toHaveLength(4)
    expect(first.flatMap((p) => [p.a, p.b]).filter((s) => s.kind === 'best')).toHaveLength(2)

    const states: Record<string, MatchState> = {}
    // Gruppe C noch nicht fertig: die erste K.-o.-Runde steht noch nicht fest – auch nicht für A und B
    const lastC = t.plan.filter((p) => p.groupId === 'g2').pop()!.id
    let tv = playGroups(t, states, new Set([lastC]))
    expect(tv.groupComplete.g0 && tv.groupComplete.g1 && !tv.groupComplete.g2).toBe(true)
    expect(tv.matches.filter((m) => m.plan.stage === 'ko' && m.plan.round === 0).every((m) => m.status === 'waiting')).toBe(true)

    tv = playGroups(t, states)
    const qf = tv.matches.filter((m) => m.plan.stage === 'ko' && m.plan.round === 0)
    expect(qf.every((m) => m.status === 'ready')).toBe(true)
    const ids = qf.flatMap((m) => [m.a!, m.b!])
    expect(new Set(ids).size).toBe(8)
    // Alle Ersten und Zweiten sind dabei
    for (const g of t.groups) for (const r of tv.standings[g.id].slice(0, 2)) expect(ids).toContain(r.participantId)
    // Genau zwei Dritte – bei Gleichstand nach Gruppen-Reihenfolge: aus A und B
    const thirds = t.groups.map((g) => tv.standings[g.id][2].participantId)
    expect(ids.filter((id) => thirds.includes(id))).toEqual(expect.arrayContaining([thirds[0], thirds[1]]))
    expect(ids).not.toContain(thirds[2])
    const gOf = groupOfIn(t)
    for (const m of qf) expect(gOf(m.a!)).not.toBe(gOf(m.b!))
    // Ein Gruppenspiel lässt sich korrigieren, solange die K.-o.-Runde nicht begonnen hat
    expect(canReopen(tv, lastC)).toBe(true)
    states[qf[0].plan.id] = { ...play(tv, qf[0].plan.id, 0), visits: [] , startSide: 0 }
    tv = deriveTournament(t, states)
    expect(canReopen(tv, t.plan.find((p) => p.groupId === 'g0')!.id)).toBe(false)
  })

  it('Halbfinale mit 3 Gruppen: der beste Zweite trifft nicht auf seinen Gruppensieger', () => {
    const t = createTournament({ name: 'HF', date: '2027-01-02', mode: 'team', players: [], participants: field(12), settings: settings({ koSize: 4 }) })
    const tv = playGroups(t, {})
    const semis = tv.matches.filter((m) => m.plan.stage === 'ko' && m.plan.round === 0)
    const ids = semis.flatMap((m) => [m.a!, m.b!])
    // Alle Zweiten sind gleich gut – der aus Gruppe A ist der „beste“ und müsste eigentlich gegen A1
    const a2 = tv.standings.g0[1].participantId
    expect(ids).toContain(a2)
    for (const g of t.groups) expect(ids).toContain(tv.standings[g.id][0].participantId)
    const gOf = groupOfIn(t)
    for (const m of semis) expect(gOf(m.a!)).not.toBe(gOf(m.b!))
  })

  it('tauscht nur Plätze derselben Stufe', () => {
    const g: Record<string, string> = { a1: 'A', a2: 'A', b1: 'B', b2: 'B' }
    const pairs: [{ pid: string; tier: string }, { pid: string; tier: string }][] = [
      [
        { pid: 'a1', tier: 'p1' },
        { pid: 'a2', tier: 'p2' },
      ],
      [
        { pid: 'b1', tier: 'p1' },
        { pid: 'b2', tier: 'p2' },
      ],
    ]
    avoidSameGroup(pairs, (pid) => g[pid])
    expect(pairs.map((m) => m.map((s) => s.pid))).toEqual([
      ['a1', 'b2'],
      ['b1', 'a2'],
    ])
  })
})

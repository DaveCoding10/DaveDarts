import { describe, expect, it } from 'vitest'
import { planSummary } from '../lib/draw'
import { scheduleSections } from '../lib/schedule'
import { replay } from './match'
import { createTournament, deriveTournament, koRoundKey, koRoundList, matchSettingsFor, roundSettings, type TournamentView } from './tournament'
import type { MatchSettings, MatchState, Participant, Side, TournamentSettings, Visit } from './types'

const M: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 1, bestOfSets: 1 }

const settings = (over: Partial<TournamentSettings> = {}): TournamentSettings => ({
  format: 'ko',
  match: M,
  thirdPlace: true,
  groupCount: 1,
  qualifiersPerGroup: 2,
  startRule: 'first',
  inputMode: 'visit',
  ...over,
})

const field = (n: number): Participant[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Team ${i}`, playerIds: [`s${i}`] }))

/** Ein Leg mehr: die gewinnende Seite wirft 180, 180, 141 Checkout, die andere 60er – mit den Regeln des Spiels. */
function playLeg(tv: TournamentView, id: string, win: Side, prev?: MatchState): MatchState {
  const m = tv.byId[id]
  const parts = Object.fromEntries(tv.t.participants.map((p) => [p.id, p]))
  const sides: [string[], string[]] = [parts[m.a!].playerIds, parts[m.b!].playerIds]
  const visits: Visit[] = [...(prev?.visits ?? [])]
  let view = replay(m.settings, 0, visits, sides)
  const legs = view.legsWonTotal[win]
  let k = 0
  while (!view.finished && view.legsWonTotal[win] === legs) {
    const s = view.turn!
    if (s === win) {
      const sc = [180, 180, 141][k++]
      visits.push({ s, p: view.currentPlayer!, pts: sc, th: sc, d: 3, dd: sc === 141 ? 1 : 0, c: sc === 141 || undefined })
    } else visits.push({ s, p: view.currentPlayer!, pts: 60, th: 60, d: 3, dd: 0 })
    view = replay(m.settings, 0, visits, sides)
  }
  return { id, tid: tv.t.id, startSide: 0, visits, updatedAt: 0 }
}

describe('Spiellänge pro K.-o.-Runde', () => {
  it('nimmt die eigene Länge der Runde, sonst die normale', () => {
    const s = settings({ koBestOf: { k2: 5, k1: 7 } })
    expect(roundSettings(s, null).bestOfLegs).toBe(1)
    expect(roundSettings(s, 'k4').bestOfLegs).toBe(1)
    expect(roundSettings(s, 'k2').bestOfLegs).toBe(5)
    expect(roundSettings(s, koRoundKey(1)).bestOfLegs).toBe(7)
    expect(roundSettings(s, koRoundKey('third'))).toBe(s.match)
    // mit Sätzen zählt die Länge die Sätze, die Legs pro Satz bleiben
    const sets = settings({ match: { ...M, bestOfLegs: 3, bestOfSets: 3 }, koBestOf: { k1: 5 } })
    expect(roundSettings(sets, 'k1')).toMatchObject({ bestOfSets: 5, bestOfLegs: 3 })
  })

  it('listet die Runden in Spielreihenfolge', () => {
    expect(koRoundList(8, true).map((r) => r.name)).toEqual(['Viertelfinale', 'Halbfinale', 'Spiel um Platz 3', 'Finale'])
    expect(koRoundList(4, false).map((r) => r.key)).toEqual(['k2', 'k1'])
    expect(koRoundList(2, true).map((r) => r.key)).toEqual(['k1'])
  })

  it('wertet das Halbfinale als Best of 3 und das Finale als Best of 5', () => {
    const t = createTournament({ name: 'T', date: '2027-01-02', mode: 'single', players: [], participants: field(4), settings: settings({ koBestOf: { k2: 3, k1: 5 } }) }, 't1', 0)
    expect(t.plan.map((p) => [p.id, matchSettingsFor(t, p).bestOfLegs])).toEqual([
      ['ko0-0', 3],
      ['ko0-1', 3],
      ['ko1-0', 5],
      ['third', 1],
    ])
    const states: Record<string, MatchState> = {}
    let tv = deriveTournament(t, states)
    states['ko0-0'] = playLeg(tv, 'ko0-0', 0)
    tv = deriveTournament(t, states)
    // nach einem Leg ist das Halbfinale noch nicht vorbei
    expect(tv.byId['ko0-0'].status).toBe('live')
    states['ko0-0'] = playLeg(tv, 'ko0-0', 0, states['ko0-0'])
    tv = deriveTournament(t, states)
    expect(tv.byId['ko0-0'].status).toBe('done')
    expect(tv.byId['ko0-0'].view?.legsWonTotal).toEqual([2, 0])

    states['ko0-1'] = playLeg(tv, 'ko0-1', 1)
    states['ko0-1'] = playLeg(tv, 'ko0-1', 1, states['ko0-1'])
    tv = deriveTournament(t, states)
    let final: MatchState | undefined
    for (let i = 0; i < 3; i++) {
      final = playLeg(tv, 'ko1-0', 0, final)
      states['ko1-0'] = final
      tv = deriveTournament(t, states)
      expect(tv.byId['ko1-0'].status).toBe(i < 2 ? 'live' : 'done')
    }
    // Spiel um Platz 3 ohne eigene Länge: ein Leg reicht
    states.third = playLeg(tv, 'third', 0)
    tv = deriveTournament(t, states)
    expect(tv.byId.third.status).toBe('done')
    expect(tv.finished).toBe(true)
  })

  it('zeigt die eigene Länge im Spielplan und rechnet sie in die Dauer ein', () => {
    const s = settings({ koBestOf: { k1: 5 } })
    const t = createTournament({ name: 'T', date: '2027-01-02', mode: 'single', players: [], participants: field(4), settings: s }, 't1', 0)
    const secs = scheduleSections(deriveTournament(t, {}))
    expect(secs.map((x) => [x.title, x.bestOf])).toEqual([
      ['Halbfinale', undefined],
      ['Spiel um Platz 3', undefined],
      ['Finale', 'Best of 5'],
    ])
    expect(planSummary(4, s).legs).toBeGreaterThan(planSummary(4, settings()).legs)
  })
})

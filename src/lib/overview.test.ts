import { describe, expect, it } from 'vitest'
import { replay } from '../domain/match'
import { createTournament, deriveTournament, makeTeams, type TournamentView } from '../domain/tournament'
import type { MatchSettings, MatchState, Player, Side, TournamentSettings, Visit } from '../domain/types'
import { daysBetween, deleteFacts, pickFeatured, summarize, untilLabel } from './overview'

const M501: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 3, bestOfSets: 1 }
const settings: TournamentSettings = {
  format: 'groups',
  match: M501,
  thirdPlace: false,
  groupCount: 2,
  qualifiersPerGroup: 1,
  startRule: 'first',
  inputMode: 'visit',
  boards: 2,
}

const ps: Player[] = ['Anna', 'Ben', 'Carla', 'David', 'Emil', 'Fritz', 'Gina', 'Hans'].map((n) => ({ id: n.toLowerCase(), name: n }))
const teams = makeTeams([
  [ps[0], ps[1]],
  [ps[2], ps[3]],
  [ps[4], ps[5]],
  [ps[6], ps[7]],
])

function sidesOf(tv: TournamentView, matchId: string): [string[], string[]] {
  const m = tv.byId[matchId]
  const parts = Object.fromEntries(tv.t.participants.map((p) => [p.id, p]))
  return [parts[m.a!].playerIds, parts[m.b!].playerIds]
}

/** Spielt ein Spiel komplett: Seite `win` wirft 180, 180, 141; die andere 60er. */
function playMatch(tv: TournamentView, matchId: string, win: Side): MatchState {
  const sides = sidesOf(tv, matchId)
  const visits: Visit[] = []
  let view = replay(M501, 0, visits, sides)
  let k = 0
  while (!view.finished) {
    const turn = view.turn!
    const sc = turn === win ? [180, 180, 141][k++ % 3] : 60
    const c = turn === win && sc === 141
    visits.push({ s: turn, p: view.currentPlayer!, pts: sc, th: sc, d: 3, dd: c ? 1 : 0, c: c || undefined })
    view = replay(M501, 0, visits, sides)
  }
  return { id: matchId, tid: tv.t.id, startSide: 0, visits, updatedAt: 0 }
}

const make = (date: string) =>
  createTournament({ name: 'Neujahrsturnier', date, mode: 'team', players: ps, participants: teams, settings }, 'nt')

describe('Turnierübersicht', () => {
  it('zählt Tage zwischen zwei Daten', () => {
    expect(daysBetween('2026-12-28', '2027-01-02')).toBe(5)
    expect(daysBetween('2027-01-02', '2027-01-02')).toBe(0)
    expect(daysBetween('2027-01-03', '2027-01-02')).toBe(-1)
    expect(untilLabel(0)).toBe('heute')
    expect(untilLabel(89)).toBe('in 89 Tagen')
  })

  it('ein angelegtes Turnier ohne Spiele ist geplant, nach dem Datum offen', () => {
    const tv = deriveTournament(make('2027-01-02'), {})
    const s = summarize(tv, '2026-12-28')
    expect(s.status).toBe('planned')
    expect(s.daysUntil).toBe(5)
    expect(s.modeLabel).toBe('Zweier-Turnier')
    expect(s.sizeLabel).toBe('4 Teams')
    expect(s.boards).toBe(2)
    expect(summarize(tv, '2027-01-05').status).toBe('open')
  })

  it('zeigt laufende Spiele mit Board, Rest und Spieler am Wurf', () => {
    const t = make('2027-01-02')
    let tv = deriveTournament(t, {})
    const first = tv.matches.find((m) => m.status === 'ready')!
    const sides = sidesOf(tv, first.plan.id)
    // Seite 0 wirft 100, Seite 1 wirft 60 – jetzt ist der zweite Spieler von Seite 0 dran
    const visits: Visit[] = [
      { s: 0, p: sides[0][0], pts: 100, th: 100, d: 3, dd: 0 },
      { s: 1, p: sides[1][0], pts: 60, th: 60, d: 3, dd: 0 },
    ]
    tv = deriveTournament(t, { [first.plan.id]: { id: first.plan.id, tid: t.id, startSide: 0, visits, board: 1, updatedAt: 0 } })
    const s = summarize(tv, '2027-01-02')
    expect(s.status).toBe('live')
    // zwei Gruppen mit je zwei Teams: nur ein Spieltag
    expect(s.phase).toBe('Gruppenphase · Spieltag 1')
    expect(s.live).toHaveLength(1)
    const live = s.live[0]
    expect(live.board).toBe(1)
    expect(live.label).toBe('Gruppe A')
    expect(live.leg).toBe('Leg 1')
    expect(live.rest).toEqual([401, 441])
    expect(live.turn).toBe(0)
    expect(live.thrower).toBe(1)
    expect(live.sides[0].players).toHaveLength(2)
  })

  it('ein beendetes Turnier hat einen Sieger', () => {
    const t = make('2027-01-02')
    const states: Record<string, MatchState> = {}
    let tv = deriveTournament(t, states)
    let guard = 0
    while (!tv.finished && guard++ < 20) {
      const next = tv.matches.find((m) => m.status === 'ready')!
      states[next.plan.id] = playMatch(tv, next.plan.id, 0)
      tv = deriveTournament(t, states)
    }
    const s = summarize(tv, '2027-01-02')
    expect(s.status).toBe('done')
    expect(s.phase).toBe('Beendet')
    expect(s.winner?.players).toHaveLength(2)
    expect(s.done).toBe(s.total)
  })

  it('sagt vor dem Löschen, was verloren geht', () => {
    const t = make('2027-01-02')
    expect(deleteFacts(deriveTournament(t, {}))).toEqual({ played: 0, counted: false, lines: ['Es wurde noch kein Spiel gespielt.'] })
    const states: Record<string, MatchState> = {}
    let tv = deriveTournament(t, states)
    const first = tv.matches.find((m) => m.status === 'ready')!
    states[first.plan.id] = playMatch(tv, first.plan.id, 0)
    tv = deriveTournament(t, states)
    const f = deleteFacts(tv)
    expect(f.counted).toBe(true)
    expect(f.lines[0]).toBe(`1 von ${tv.total} Spielen gespielt. Alle Würfe und Ergebnisse werden mitgelöscht.`)
    expect(f.lines[1]).toBe('Es zählt für die Statistik: Es verschwindet auch aus Rekorden, Ruhmeshalle und Spielerprofilen.')
    // Testturnier: kein Satz zur Statistik
    expect(deleteFacts(deriveTournament({ ...t, noStats: true }, states)).lines).toHaveLength(1)
    // Fertig gespielt: auch der Titel ist weg
    let guard = 0
    while (!tv.finished && guard++ < 20) {
      const next = tv.matches.find((m) => m.status === 'ready')!
      states[next.plan.id] = playMatch(tv, next.plan.id, 0)
      tv = deriveTournament(t, states)
    }
    expect(deleteFacts(tv).lines[1]).toMatch(/ – auch der Titel von .+ & .+\.$/)
  })

  it('zeigt oben das laufende, sonst das nächste geplante Turnier', () => {
    const base = summarize(deriveTournament(make('2027-01-02'), {}), '2026-12-28')
    const later = { ...base, id: 'b', daysUntil: 40 }
    const done = { ...base, id: 'c', status: 'done' as const }
    expect(pickFeatured([later, base, done])?.daysUntil).toBe(5)
    const live = { ...base, id: 'd', status: 'live' as const }
    expect(pickFeatured([later, live, base])?.id).toBe('d')
    expect(pickFeatured([done])).toBeNull()
  })
})

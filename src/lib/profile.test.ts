import { describe, expect, it } from 'vitest'
import { createTournament, deriveTournament } from '../domain/tournament'
import type { ID, MatchSettings, MatchState, Tournament, Visit } from '../domain/types'
import { buildRoster } from './players'
import { buildProfile, chartAxis, profileSubline, shortMonth } from './profile'

const S: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 1, bestOfSets: 1 }

/** Turnier mit einem einzigen Spiel (Finale) zwischen zwei Teilnehmern */
function final(id: string, date: string, sides: string[][], extra: Partial<Tournament> = {}): Tournament {
  const players = sides.flat().map((n) => ({ id: 'p-' + n.toLowerCase(), name: n }))
  const t = createTournament(
    {
      name: id,
      date,
      mode: sides[0].length > 1 ? 'team' : 'single',
      players,
      participants: sides.map((s, i) => ({ id: `${id}-${i}`, name: s.join(' & '), playerIds: s.map((n) => 'p-' + n.toLowerCase()) })),
      settings: { format: 'ko', match: S, thirdPlace: false, groupCount: 1, qualifiersPerGroup: 1, startRule: 'bull', inputMode: 'visit', boards: 1 },
    },
    id,
  )
  return { ...t, ...extra }
}

/** Würfe als [Spieler, Punkte, Checkout?] */
function play(t: Tournament, throws: [string, number, boolean?][]): Record<ID, MatchState> {
  const m = t.plan[0]
  const r = deriveTournament(t, {}).byId[m.id]
  const sideOf = (pid: string) => (t.participants.find((p) => p.id === r.a)!.playerIds.includes(pid) ? 0 : 1)
  const visits: Visit[] = throws.map(([n, pts, c]) => {
    const p = 'p-' + n.toLowerCase()
    return { s: sideOf(p), p, pts, th: pts, d: 3, dd: c ? 1 : 0, ...(c ? { c: true } : {}) }
  })
  return { [m.id]: { id: m.id, tid: t.id, startSide: visits[0].s, visits, updatedAt: 1 } }
}

describe('Spielerprofil', () => {
  const t1 = final('Neujahr 2025', '2025-01-02', [['Anna'], ['Ben']])
  const s1 = play(t1, [
    ['Anna', 180],
    ['Ben', 60],
    ['Anna', 180],
    ['Ben', 60],
    ['Anna', 141, true],
  ])
  const t2 = final('Neujahr 2026', '2026-01-02', [
    ['Anna', 'Carla'],
    ['Ben', 'David'],
  ])
  const s2 = play(t2, [
    ['Anna', 100],
    ['Ben', 100],
    ['Carla', 100],
    ['David', 100],
    ['Anna', 100],
    ['Ben', 100],
    ['Carla', 100],
    ['David', 100],
    ['Anna', 101, true],
  ])
  // Testturnier: steht in der Liste, zählt aber nicht
  const t3 = final('Probe', '2026-01-01', [['Anna'], ['Ben']], { noStats: true })
  const s3 = play(t3, [
    ['Ben', 180],
    ['Anna', 20],
    ['Ben', 151],
    ['Anna', 20],
    ['Ben', 170, true],
  ])
  const views = [deriveTournament(t1, s1), deriveTournament(t2, s2), deriveTournament(t3, s3)]
  const roster = buildRoster([], [t1, t2, t3])
  const anna = roster.find((e) => e.name === 'Anna')!
  const ben = roster.find((e) => e.name === 'Ben')!

  it('zeigt Werte ohne Testturniere, mit Platz und Ort der Bestwerte', () => {
    const p = buildProfile(anna, views, roster, '2026-12-28')
    expect(p.tournaments).toBe(3)
    expect(p.titles).toBe(2)
    expect(p.line.matches).toBe(2)
    expect(p.line.t180).toBe(2)
    expect(p.line.highFinish).toBe(141)
    expect(p.highFinishAt).toBe('Neujahr 2025')
    expect(p.bestLegAt).toBe('Neujahr 2025')
    expect(p.last180At).toBe('Neujahr 2025')
    expect(p.rankAvg).toEqual({ place: 1, of: 4 })
    expect(p.rank180).toEqual({ place: 1, of: 1 })
    expect(p.history.map((h) => [h.name, h.test])).toEqual([
      ['Neujahr 2026', false],
      ['Probe', true],
      ['Neujahr 2025', false],
    ])
    expect(p.partners).toEqual([{ name: 'Carla', tournaments: 1, titles: 1 }])
    // Verlauf je Turnier, ältestes zuerst, ohne Testturnier
    expect(p.chart?.mode).toBe('tournaments')
    expect(p.chart?.bars.map((b) => b.label)).toEqual(['Jan 25', 'Jan 26'])
    expect(profileSubline(p)).toBe('3 Turniere seit Januar 2025')
  })

  it('zeigt mit nur einem Turnier den Average je Spiel', () => {
    const one = [deriveTournament(t1, s1)]
    const r = buildRoster([], [t1])
    const p = buildProfile(r.find((e) => e.name === 'Ben')!, one, r, '2026-12-28')
    expect(p.chart?.mode).toBe('matches')
    expect(p.chart?.title).toBe('Average je Spiel · Neujahr 2025')
    expect(p.chart?.bars).toHaveLength(1)
    expect(p.chart?.bars[0].value).toBe(60)
    expect(p.chart?.bars[0].full).toContain('gegen Anna (verloren)')
    expect(p.highFinishAt).toBe('')
    expect(profileSubline(p)).toBe('1 Turnier · Neujahr 2025')
  })

  it('kommt ohne Turnier aus', () => {
    const r = [...roster, { id: 'p-neu', name: 'Neu', pot: 0, hidden: false }]
    const p = buildProfile(r[r.length - 1], views, r, '2026-12-28')
    expect(p.tournaments).toBe(0)
    expect(p.chart).toBeNull()
    expect(p.rankAvg).toBeNull()
    expect(profileSubline(p)).toBe('Noch in keinem Turnier')
  })

  it('teilt Plätze bei Gleichstand', () => {
    const p = buildProfile(ben, views, roster, '2026-12-28')
    expect(p.rank180).toBeNull()
    expect(p.rankAvg?.of).toBe(4)
  })

  it('wählt eine Achse ab 0 mit etwas Luft nach oben', () => {
    expect(chartAxis([51.2, 62.7])).toEqual({ lo: 0, hi: 80, ticks: [0, 20, 40, 60, 80] })
    expect(chartAxis([41.5, 55])).toEqual({ lo: 0, hi: 60, ticks: [0, 10, 20, 30, 40, 50, 60] })
    expect(chartAxis([12, 95]).ticks).toEqual([0, 20, 40, 60, 80, 100])
    expect(chartAxis([3]).hi).toBe(20)
    expect(shortMonth('2027-01-02')).toBe('Jan 27')
  })
})

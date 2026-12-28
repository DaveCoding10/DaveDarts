import { describe, expect, it } from 'vitest'
import { createTournament, deriveTournament } from '../domain/tournament'
import type { ID, MatchSettings, MatchState, Tournament, Visit } from '../domain/types'
import { buildAllStats, recordValue, statsLine } from './allstats'
import { buildRoster } from './players'

const S: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 1, bestOfSets: 1 }

/** Turnier mit einem einzigen Spiel (Finale) zwischen zwei Teilnehmern */
function final(id: string, date: string, sides: string[][], extra: Partial<Tournament> = {}): Tournament {
  const names = sides.flat()
  const players = names.map((n) => ({ id: 'p-' + n.toLowerCase(), name: n }))
  const team = sides[0].length > 1
  const t = createTournament(
    {
      name: id,
      date,
      mode: team ? 'team' : 'single',
      players,
      participants: sides.map((s, i) => ({ id: `${id}-${i}`, name: s.join(' & '), playerIds: s.map((n) => 'p-' + n.toLowerCase()) })),
      settings: { format: 'ko', match: S, thirdPlace: false, groupCount: 1, qualifiersPerGroup: 1, startRule: 'bull', inputMode: 'visit', boards: 1 },
    },
    id,
  )
  return { ...t, ...extra }
}

/** Würfe als [Spieler, Punkte, Checkout?]; die Seite ergibt sich aus der Auslosung */
function play(t: Tournament, throws: [string, number, boolean?][], at = 1): Record<ID, MatchState> {
  const m = t.plan[0]
  const r = deriveTournament(t, {}).byId[m.id]
  const sideOf = (pid: string) => (t.participants.find((p) => p.id === r.a)!.playerIds.includes(pid) ? 0 : 1)
  const visits: Visit[] = throws.map(([n, pts, c]) => {
    const p = 'p-' + n.toLowerCase()
    return { s: sideOf(p), p, pts, th: pts, d: 3, dd: c ? 1 : 0, ...(c ? { c: true } : {}) }
  })
  return { [m.id]: { id: m.id, tid: t.id, startSide: visits[0].s, visits, updatedAt: at } }
}

describe('Statistik über alle Turniere', () => {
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
  // Testturnier mit einem 170er – darf nirgends auftauchen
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

  it('zählt Turniere, Titel und Spiele – ohne Testturniere', () => {
    const s = buildAllStats(views, roster, 'player', null, '2026-12-28')
    expect(s.tournaments).toBe(2)
    expect(s.games).toBe(2)
    expect(s.players).toBe(4)
    expect(s.excluded.map((t) => t.id)).toEqual(['Probe'])
    expect(statsLine(s)).toBe('2 Turniere · 4 Spieler · 2 Spiele · seit Januar 2025')
    const anna = s.rows.find((r) => r.who.name === 'Anna')!
    expect([anna.tournaments, anna.titles, anna.line.matches, anna.line.t180]).toEqual([2, 2, 2, 2])
    expect(s.rows[0].who.name).toBe('Anna')
  })

  it('findet Rekorde mit Turnier, Runde und Gegner', () => {
    const s = buildAllStats(views, roster, 'player', null, '2026-12-28')
    const top = s.records.finish.entries[0]
    expect([top.who.name, top.value, top.moment?.tournament, top.moment?.stage, top.moment?.vs]).toEqual(['Anna', 141, 'Neujahr 2025', 'Finale', 'Ben'])
    expect(s.records.finish.entries.some((e) => e.value === 170)).toBe(false)
    // Kürzestes Leg: im Einzel 9 Darts; im Zweier zählen die Darts des ganzen Teams (15)
    expect(s.records.leg.entries.map((e) => [e.who.name, e.value])).toEqual([
      ['Anna', 9],
      ['Anna & Carla', 15],
    ])
    expect(s.records.t180.entries[0]).toMatchObject({ value: 2, note: 'in 2 Spielen' })
    expect(s.records.streak.entries[0]).toMatchObject({ value: 2, note: 'Neujahr 2025 bis Neujahr 2026 · läuft noch' })
    expect(recordValue('leg', 9)).toBe('9 Darts')
    // Ein Spiel-Ø zählt erst ab 12 Darts – hier hat niemand so viele geworfen
    expect(s.records.matchAvg.entries).toEqual([])
    expect(recordValue('matchAvg', 81.3)).toBe('81,30')
  })

  it('zeigt die Ruhmeshalle, das neueste Turnier zuerst', () => {
    const s = buildAllStats(views, roster, 'player', null, '2026-12-28')
    expect(s.hall.map((h) => [h.name, h.champions.join(' & '), h.final])).toEqual([
      ['Neujahr 2026', 'Anna & Carla', 'Finale 1:0 gegen Ben & David'],
      ['Neujahr 2025', 'Anna', 'Finale 1:0 gegen Ben'],
    ])
  })

  it('nimmt in der Team-Ansicht nur Zweier-Turniere und filtert nach einem Turnier', () => {
    const teams = buildAllStats(views, roster, 'participant', null, '2026-12-28')
    expect(teams.hasTeams).toBe(true)
    expect(teams.rows.map((r) => r.who.name)).toEqual(['Anna & Carla', 'Ben & David'])
    const one = buildAllStats(views, roster, 'player', 'Neujahr 2025', '2026-12-28')
    expect(one.tournaments).toBe(1)
    expect(one.hall.map((h) => h.name)).toEqual(['Neujahr 2025'])
    expect(statsLine(one)).toBe('1 Turnier · 2 Spieler · 1 Spiel')
  })

  it('führt umbenannte Spieler über die ID zusammen und kennt das nächste Turnier', () => {
    const next = final('Neujahr 2027', '2027-01-02', [['Anna'], ['Ben']])
    const renamed = buildRoster([{ id: 'p-anna', name: 'Anna K.', createdAt: 1, updatedAt: 1 }], [t1, t2, next])
    const s = buildAllStats([...views, deriveTournament(next, {})], renamed, 'player', null, '2026-12-28')
    expect(s.rows[0].who.name).toBe('Anna K.')
    expect(s.hall[1].champions).toEqual(['Anna K.'])
    expect(s.next).toMatchObject({ name: 'Neujahr 2027', live: false })
  })
})

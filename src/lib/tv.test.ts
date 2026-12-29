import { describe, expect, it } from 'vitest'
import { createTournament, deriveTournament } from '../domain/tournament'
import type { ID, MatchSettings, MatchState, Tournament, Visit } from '../domain/types'
import { buildRoster } from './players'
import { emptyLine } from '../domain/stats'
import type { TableRow } from './allstats'
import { buildTvStats, byToday, defenderNote, hasStarted, playerPages, titleNote, topScore } from './tv'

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

/** Würfe als [Spieler, Punkte, Checkout?, Darts?] */
function play(t: Tournament, throws: [string, number, boolean?, string[]?][], at = 1): Record<ID, MatchState> {
  const m = t.plan[0]
  const r = deriveTournament(t, {}).byId[m.id]
  const sideOf = (pid: string) => (t.participants.find((p) => p.id === r.a)!.playerIds.includes(pid) ? 0 : 1)
  const visits: Visit[] = throws.map(([n, pts, c, ds]) => {
    const p = 'p-' + n.toLowerCase()
    return { s: sideOf(p), p, pts, th: pts, d: 3, dd: c ? 1 : 0, ...(c ? { c: true } : {}), ...(ds ? { ds } : {}) }
  })
  return { [m.id]: { id: m.id, tid: t.id, startSide: visits[0].s, visits, board: 1, updatedAt: at } }
}

// Vor einem Jahr: Anna checkt 141 und spielt ein 9-Darts-Leg
const t1 = final('Neujahr 2026', '2026-01-02', [['Anna'], ['Ben']])
const v1 = deriveTournament(
  t1,
  play(t1, [
    ['Anna', 180],
    ['Ben', 60],
    ['Anna', 180],
    ['Ben', 60],
    ['Anna', 141, true],
  ]),
)
const t3 = final('Neujahr 2027', '2027-01-02', [['Anna'], ['Ben']])
const roster = buildRoster([], [t1, t3])

describe('TV: Bestwerte heute', () => {
  it('zeigt die Bestwerte von heute – ohne Vergleich mit früheren Turnieren', () => {
    const v3 = deriveTournament(
      t3,
      play(t3, [
        ['Ben', 100],
        ['Anna', 60],
        ['Ben', 100],
        ['Anna', 60],
        ['Ben', 100],
        ['Anna', 60],
        ['Ben', 100],
        ['Anna', 60],
        ['Ben', 101, true],
      ]),
    )
    const s = buildTvStats([v1, v3], roster, v3, '2027-01-02')
    const by = Object.fromEntries(s.today.map((r) => [r.kind, r]))
    expect(by.finish).toMatchObject({ value: '101', who: 'Ben', where: 'Finale · gegen Anna' })
    expect(by.leg.value).toBe('15 Darts')
    expect(by.matchAvg.value).toBe('100,20')
    // Keine 180er heute: keine Zeile
    expect(by.t180).toBeUndefined()
    // Höchste Aufnahme: das 101er-Finish zählt auch als Aufnahme – Annas 180 von vor einem Jahr spielt keine Rolle
    expect(by.score).toEqual({ kind: 'score', title: 'Höchste Aufnahme', value: '101', who: 'Ben', players: ['Ben'], where: 'Finale · gegen Anna' })
    expect(s.today.map((r) => r.kind)).toEqual(['finish', 'score', 'matchAvg', 'leg'])
    expect(s.counted).toBe(true)
    expect(titleNote(s, ['Ben'])).toBe('Der erste Titel')
    expect(titleNote({ ...s, counted: false }, ['Ben'])).toBe('')
  })

  it('listet jeden Spieler von heute, bester Ø zuerst', () => {
    const throws: [string, number, boolean?, string[]?][] = [
      ['Ben', 180],
      ['Anna', 60],
      ['Ben', 151],
    ]
    const v = deriveTournament(t3, play(t3, throws))
    expect(hasStarted(v)).toBe(true)
    const s = buildTvStats([v1, v], roster, v, '2027-01-02')
    expect(s.players.map((r) => r.who.name)).toEqual(['Ben', 'Anna'])
    // Das Spiel läuft noch: es zählt erst am Ende als Spiel
    expect(s.players[0].line).toMatchObject({ darts: 6, points: 331, t180: 1, matches: 0 })
    // Annas Würfe von vor einem Jahr zählen nicht mit
    expect(s.players[1].line).toMatchObject({ darts: 3, points: 60, t180: 0 })
    expect(s.waiting).toBe(0)

    // Wer noch nicht geworfen hat, fehlt in der Liste und wird gezählt
    const four = final('Vier', '2027-01-02', [['Anna', 'Ben'], ['Carla', 'David']])
    const vf = deriveTournament(four, play(four, [['Anna', 100], ['Carla', 45]]))
    const sf = buildTvStats([vf], buildRoster([], [four]), vf, '2027-01-02')
    expect(sf.players.map((r) => r.who.name)).toEqual(['Anna', 'Carla'])
    expect(sf.waiting).toBe(2)

    // Nur der Ø zählt – bei gleichem Ø steht vorn, wer mehr geworfen hat
    const row = (name: string, points: number, darts: number, matches: number): TableRow => ({
      who: { key: name, name, players: [name] },
      tournaments: 1,
      titles: 0,
      ranked: true,
      line: { ...emptyLine(name, name), points, darts, matches },
    })
    const rows = [row('Carla', 180, 3, 0), row('Ben', 501, 15, 1), row('David', 300, 15, 1), row('Ida', 60, 3, 0), row('Emil', 120, 6, 0)]
    expect([...rows].sort(byToday).map((r) => r.who.name)).toEqual(['Carla', 'Ben', 'David', 'Emil', 'Ida'])
  })

  it('verteilt viele Spieler gleichmäßig auf Seiten', () => {
    const n = (k: number) => Array.from({ length: k }, (_, i) => i)
    expect(playerPages(n(0))).toEqual([])
    expect(playerPages(n(12)).map((p) => p.length)).toEqual([12])
    expect(playerPages(n(13)).map((p) => p.length)).toEqual([7, 6])
    expect(playerPages(n(24)).map((p) => p.length)).toEqual([12, 12])
    expect(playerPages(n(25)).map((p) => p.length)).toEqual([9, 9, 7])
  })

  it('zählt bei der höchsten Aufnahme mit, wie oft sie fiel', () => {
    const v = deriveTournament(t3, play(t3, [['Ben', 140], ['Anna', 140], ['Ben', 140], ['Anna', 0, false], ['Ben', 100]]))
    const top = topScore(v)!
    expect(top.value).toBe(140)
    expect(top.hits.map((h) => h.pid)).toEqual(['p-ben', 'p-anna', 'p-ben'])
    const s = buildTvStats([v], roster, v, '2027-01-02')
    expect(s.today.find((r) => r.kind === 'score')).toMatchObject({ who: 'Ben', where: '3× geworfen · auch Anna' })
    const many = final('Viele', '2027-01-02', [['Anna', 'Ben', 'Carla', 'David'], ['Emil', 'Fritz', 'Gina', 'Hans']])
    const names = ['Anna', 'Emil', 'Ben', 'Fritz', 'Carla', 'Gina']
    const vm = deriveTournament(many, play(many, names.map((n) => [n, 140] as [string, number])))
    expect(buildTvStats([vm], buildRoster([], [many]), vm, '2027-01-02').today.find((r) => r.kind === 'score')!.where).toBe('6× geworfen · auch Emil, Ben und 3 weitere')
    const two = deriveTournament(many, play(many, names.slice(0, 3).map((n) => [n, 140] as [string, number])))
    expect(buildTvStats([two], buildRoster([], [many]), two, '2027-01-02').today.find((r) => r.kind === 'score')!.where).toBe('3× geworfen · auch Emil und Ben')
    // Überworfen zählt nicht
    const bust = deriveTournament(t3, { [t3.plan[0].id]: { id: t3.plan[0].id, tid: t3.id, startSide: 0, visits: [{ s: 0, p: 'p-anna', pts: 0, th: 0, d: 3, dd: 0, b: true }], board: 1, updatedAt: 1 } })
    expect(topScore(bust)).toBeNull()
  })

  it('zeigt auch im Testturnier Bestwerte, die Rekorde aller Zeiten bleiben ohne es', () => {
    const test = { ...t3, noStats: true }
    const after = deriveTournament(test, play(test, [['Ben', 180], ['Anna', 60], ['Ben', 151], ['Anna', 60], ['Ben', 170, true]]))
    const s = buildTvStats([v1, after], roster, after, '2027-01-02')
    expect(s.counted).toBe(false)
    expect(s.today.find((r) => r.kind === 'finish')!.value).toBe('170')
    expect(s.players.map((r) => r.who.name)).toEqual(['Ben', 'Anna'])
    expect(s.all.records.finish.entries[0].value).toBe(141)
  })

  it('beschreibt, wo die Titelverteidiger spielen', () => {
    const t = final('Neujahr 2027', '2027-01-02', [
      ['Anna', 'Ben'],
      ['Jonas', 'Ida'],
    ])
    const tv = deriveTournament(t, {})
    expect(hasStarted(tv)).toBe(false)
    expect(defenderNote(tv, ['Anna', 'Jonas'])).toBe('Diesmal getrennt: Anna spielt mit Ben, Jonas mit Ida.')
    expect(defenderNote(tv, ['Anna', 'Ben'])).toBe('Wieder zusammen am Start: Anna & Ben.')
    expect(defenderNote(tv, ['Anna', 'Lena'])).toBe('Diesmal ohne Lena: Anna spielt mit Ben.')
    expect(defenderNote(tv, ['Lena'])).toBe('')
    expect(defenderNote(deriveTournament(t3, {}), ['Anna'])).toBe('Wieder dabei: Anna.')
  })
})

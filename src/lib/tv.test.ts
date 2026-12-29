import { describe, expect, it } from 'vitest'
import { createTournament, deriveTournament } from '../domain/tournament'
import type { ID, MatchSettings, MatchState, Tournament, Visit } from '../domain/types'
import { buildRoster } from './players'
import { buildTvStats, defenderNote, hasStarted, newRecords, recordMarks, titleNote, topScore } from './tv'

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
  it('vergleicht mit dem Rekord aller Zeiten', () => {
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
    expect(by.finish.value).toBe('101')
    expect(by.finish.who).toBe('Ben')
    expect(by.finish.record).toEqual({ label: 'Rekord', value: '141', who: 'Anna · Neujahr 2026' })
    expect(by.finish.rest).toBe('40 fehlen zum Rekord')
    expect(by.leg.value).toBe('15 Darts')
    expect(by.leg.rest).toBe('6 Darts mehr als der Rekord')
    expect(by.leg.frac).toBeCloseTo(9 / 15)
    expect(by.matchAvg.value).toBe('100,20')
    // Annas 9-Darts-Spiel ist zu kurz für den Spiel-Ø (ab 12 Darts): Ben hält den ersten Rekord
    expect(by.matchAvg.rest).toBe('Der erste Rekord')
    expect(by.matchAvg.record).toBeNull()
    // Keine 180er heute: keine Zeile
    expect(by.t180).toBeUndefined()
    // Höchste Aufnahme: das 101er-Finish (zählt auch als Aufnahme), gegen Annas 180 von vor einem Jahr
    expect(by.score).toMatchObject({ value: '101', who: 'Ben', where: 'Finale · gegen Anna', rest: '79 fehlen zum Rekord', beaten: false })
    expect(by.score.record).toEqual({ label: 'Rekord', value: '180', who: 'Anna · Neujahr 2026' })
    expect(s.today.map((r) => r.kind)).toEqual(['finish', 'score', 'matchAvg', 'leg'])
    expect(s.counted).toBe(true)
    expect(titleNote(s, ['Ben'])).toBe('Der erste Titel')
    expect(titleNote({ ...s, counted: false }, ['Ben'])).toBe('')
  })

  it('erkennt einen neuen Rekord, aber nur einmal', () => {
    const throws: [string, number, boolean?, string[]?][] = [
      ['Ben', 180],
      ['Anna', 60],
      ['Ben', 151],
      ['Anna', 60],
    ]
    const before = deriveTournament(t3, play(t3, throws))
    expect(hasStarted(before)).toBe(true)
    const s0 = buildTvStats([v1, before], roster, before, '2027-01-02')
    const marks = recordMarks(s0, before)
    expect(marks.finish).toBe(141)
    const after = deriveTournament(t3, play(t3, [...throws, ['Ben', 170, true, ['T20', 'T20', 'D25']]]))
    const s1 = buildTvStats([v1, after], roster, after, '2027-01-02')
    const recs = newRecords(marks, s1, after)
    expect(recs.map((r) => r.kind)).toEqual(['finish'])
    expect(recs[0]).toMatchObject({ value: '170', who: 'Ben', route: 'T20 · T20 · Bull', before: { value: '141', who: 'Anna' } })
    // Stand nach dem Rekord: nichts Neues mehr
    expect(newRecords(recordMarks(s1, after), s1, after)).toEqual([])
    // 180 eingestellt: mehr geht nicht
    const top = s1.today.find((r) => r.kind === 'score')!
    expect(top).toMatchObject({ value: '180', who: 'Ben', rest: 'Rekord eingestellt – mehr geht nicht', beaten: false })
    // Bestwerte heute zeigen ihn als neuen Rekord
    const f = s1.today.find((r) => r.kind === 'finish')!
    expect(f.beaten).toBe(true)
    expect(f.rest).toBe('Neuer Rekord · bisher 141')
  })

  it('zählt bei der höchsten Aufnahme mit, wie oft sie fiel', () => {
    const v = deriveTournament(t3, play(t3, [['Ben', 140], ['Anna', 140], ['Ben', 140], ['Anna', 0, false], ['Ben', 100]]))
    const top = topScore(v)!
    expect(top.value).toBe(140)
    expect(top.hits.map((h) => h.pid)).toEqual(['p-ben', 'p-anna', 'p-ben'])
    const s = buildTvStats([v], roster, v, '2027-01-02')
    expect(s.today.find((r) => r.kind === 'score')).toMatchObject({ who: 'Ben', where: '3× geworfen · auch Anna', rest: 'Der erste Rekord', record: null })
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

  it('zeigt im Testturnier keine Rekord-Einblendung', () => {
    const test = { ...t3, noStats: true }
    const after = deriveTournament(test, play(test, [['Ben', 180], ['Anna', 60], ['Ben', 151], ['Anna', 60], ['Ben', 170, true]]))
    const s = buildTvStats([v1, after], roster, after, '2027-01-02')
    expect(newRecords({ finish: 141 }, s, after)).toEqual([])
    expect(s.today.find((r) => r.kind === 'finish')!.rest).toBe('Besser als der Rekord · bisher 141')
    // Die Rekorde aller Zeiten bleiben ohne das Testturnier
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

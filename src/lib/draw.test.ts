import { describe, expect, it } from 'vitest'
import type { Player, Tournament, TournamentSettings } from '../domain/types'
import { candidates, cleanFixed, drawAll, drawNext, drawPots, drawSlots, fixedLot, isFixedLot, knownPlayers, lotMembers, participantsFromDraw, planSummary, potForNext, potProblem, remainingIn } from './draw'

const settings = (over: Partial<TournamentSettings> = {}): TournamentSettings => ({
  format: 'groups',
  match: { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 3, bestOfSets: 1 },
  thirdPlace: false,
  groupCount: 3,
  qualifiersPerGroup: 2,
  startRule: 'bull',
  inputMode: 'visit',
  boards: 2,
  ...over,
})

// fester „Zufall“: immer das erste Los im Topf
const first = () => 0

describe('Auslosung mit zwei Töpfen', () => {
  const pots = [
    ['a1', 'a2', 'a3'],
    ['b1', 'b2', 'b3'],
  ]

  it('zieht abwechselnd aus Topf 1 und Topf 2', () => {
    expect(potForNext(pots, [], 'team')).toBe(0)
    const d1 = drawNext(pots, [], 'team', first)
    expect(d1).toEqual(['a1'])
    expect(potForNext(pots, d1, 'team')).toBe(1)
    const all = drawAll(pots, d1, 'team', first)
    expect(all).toEqual(['a1', 'b1', 'a2', 'b2', 'a3', 'b3'])
    expect(potForNext(pots, all, 'team')).toBe(-1)
    expect(drawNext(pots, all, 'team')).toBe(all)
  })

  it('bildet jedes Team aus einem Spieler pro Topf', () => {
    const players: Player[] = ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id, name: id.toUpperCase() }))
    const teams = participantsFromDraw(['a2', 'b1', 'a1', 'b2'], players, 'team')
    expect(teams.map((t) => t.name)).toEqual(['A2 & B1', 'A1 & B2'])
    expect(teams[0].playerIds).toEqual(['a2', 'b1'])
  })

  it('meldet ungleich volle Töpfe', () => {
    expect(potProblem([['a', 'b'], ['c']], 'team')).toMatch(/gleich viele/)
    expect(potProblem([['a', 'b'], ['c', 'd']], 'team')).toBe('')
    expect(potProblem([['a']], 'single')).toMatch(/mindestens 2/)
  })
})

describe('Vorschau der Startplätze', () => {
  it('verteilt reihum auf die Gruppen', () => {
    const { slots, buckets } = drawSlots(12, settings())
    expect(buckets).toEqual(['Gruppe A', 'Gruppe B', 'Gruppe C'])
    expect(slots.slice(0, 4).map((s) => s.target)).toEqual(['Gruppe A', 'Gruppe B', 'Gruppe C', 'Gruppe A'])
  })

  it('zeigt im K.O.-Baum das erste Spiel und Freilose', () => {
    const { slots, buckets } = drawSlots(6, settings({ format: 'ko' }))
    expect(buckets).toHaveLength(4)
    expect(slots.filter((s) => s.bye)).toHaveLength(2)
    expect(slots[0].target).toBe('Viertelfinale 1')
  })

  it('zählt Spiele ohne Freilose', () => {
    // 3 Gruppen à 4 = 18 Spiele, 6 Teams im K.O.: 2 VF + 2 HF + Finale
    expect(planSummary(12, settings())).toMatchObject({ matches: 23, groupMatches: 18, koTeams: 6 })
  })
})

describe('Bekannte Spieler', () => {
  const t = (date: string, players: Player[]): Tournament =>
    ({ id: date, name: date, date, mode: 'team', players, participants: [], settings: settings(), groups: [], plan: [], createdAt: 0, updatedAt: 0 }) as Tournament

  it('nimmt ID und Topf aus dem jüngsten Turnier', () => {
    const list = knownPlayers([
      t('2025-01-01', [{ id: 'alt', name: 'Anna' }, { id: 'b', name: 'Ben' }]),
      t('2026-01-01', [{ id: 'neu', name: ' anna ', pot: 1 }]),
    ])
    expect(list).toEqual([
      { id: 'neu', name: 'anna', pot: 1 },
      { id: 'b', name: 'Ben' },
    ])
  })
})

describe('Feste Teams', () => {
  const seq = (...xs: number[]) => {
    let i = 0
    return () => xs[i++ % xs.length]
  }
  const pairsOf = (d: string[]) => Array.from({ length: d.length / 2 }, (_, i) => [d[2 * i], d[2 * i + 1]])

  it('legt ein festes Team als ein Los in den ersten Topf und zieht es zusammen', () => {
    const fixed: [string, string][] = [['f1', 'f2']]
    const pots = drawPots([['a1', 'a2'], ['b1', 'b2']], fixed)
    expect(pots[0]).toEqual(['a1', 'a2', fixedLot(['f1', 'f2'])])
    for (const r of [0, 0.5, 0.99]) {
      const d = drawAll(pots, [], 'team', seq(r, 0.3, 0.7))
      expect([...d].sort()).toEqual(['a1', 'a2', 'b1', 'b2', 'f1', 'f2'])
      const pairs = pairsOf(d)
      expect(pairs).toContainEqual(['f1', 'f2'])
      // alle anderen Teams: einer aus Topf 1, einer aus Topf 2
      for (const [x, y] of pairs.filter((p) => p[0] !== 'f1')) expect([x[0], y[0]]).toEqual(['a', 'b'])
    }
  })

  it('zieht ein festes Team nur, wenn ein neues Team beginnt', () => {
    const pots = drawPots([['a', 'b', 'c', 'd']], [['f1', 'f2']])
    expect(candidates(pots, [], 'team')).toHaveLength(5)
    expect(candidates(pots, ['a'], 'team')).toEqual(['b', 'c', 'd'])
    const d = drawAll(pots, [], 'team', seq(0.99, 0.1, 0.5))
    expect(d.slice(0, 2)).toEqual(['f1', 'f2'])
    expect(remainingIn(pots, 0, ['f1', 'f2'])).toEqual(['a', 'b', 'c', 'd'])
    expect(potForNext(pots, d, 'team')).toBe(-1)
  })

  it('prüft die Zahl der übrigen Spieler und räumt ungültige Paare weg', () => {
    expect(potProblem([['a', 'b', 'c']], 'team', 1)).toMatch(/gerade Zahl Spieler \(jetzt 3\)/)
    expect(potProblem([['a', 'b']], 'team', 1)).toBe('')
    expect(potProblem([[]], 'team', 2)).toBe('')
    expect(potProblem([['a'], ['b', 'c']], 'team', 1)).toMatch(/gleich viele/)
    expect(cleanFixed([['a', 'b'], ['b', 'c'], ['x', 'd'], ['c', 'd']], ['a', 'b', 'c', 'd'])).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
    expect(lotMembers(fixedLot(['p-1', 'p-2']))).toEqual(['p-1', 'p-2'])
    expect(isFixedLot('p-1')).toBe(false)
  })
})

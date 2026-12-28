import { describe, expect, it } from 'vitest'
import type { Player, Tournament, TournamentSettings } from '../domain/types'
import { drawAll, drawNext, drawSlots, knownPlayers, participantsFromDraw, planSummary, potForNext, potProblem } from './draw'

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
    expect(planSummary(12, settings())).toEqual({ matches: 23, groupMatches: 18, koTeams: 6 })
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

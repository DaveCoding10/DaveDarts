import { describe, expect, it } from 'vitest'
import { replay, visitsLeft } from './match'
import { addMatch, emptyLine } from './stats'
import type { MatchSettings, Side, Visit } from './types'

// 6 Darts = 2 Aufnahmen pro Seite – klein, damit die Tests kurz bleiben
const M: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 3, bestOfSets: 1, maxDarts: 6 }
const SIDES: [string[], string[]] = [['anna'], ['ben']]
const v = (s: Side, pts: number, extra: Partial<Visit> = {}): Visit => ({ s, p: s === 0 ? 'anna' : 'ben', pts, th: pts, d: 3, dd: 0, ...extra })

describe('Darts-Limit pro Leg', () => {
  it('nach dem Limit wird immer ausgebullt – auch wenn eine Seite weniger Rest hat', () => {
    const limit = [v(0, 100), v(1, 60), v(0, 100), v(1, 60)]
    const view = replay(M, 0, limit, SIDES)
    expect(view.needsBull).toBe(true)
    expect(view.legs[0].limit).toBe(true)
    expect(view.legs[0].winner).toBeNull()
    expect(view.turn).toBeNull()
    // Ben hat mehr Rest, gewinnt aber das Ausbullen
    const after = replay(M, 0, [...limit, v(1, 0, { d: 0, bull: true })], SIDES)
    expect(after.legs[0].winner).toBe(1)
    expect(after.legs[0].bull).toBe(true)
    expect(after.legsWonTotal).toEqual([0, 1])
    // Nächstes Leg beginnt die andere Seite, wieder bei 501
    expect(after.current?.index).toBe(1)
    expect(after.turn).toBe(1)
    expect(after.remaining).toEqual([501, 501])
    expect(after.needsBull).toBe(false)
  })

  it('alte Spiele ohne Bull-Wurf bleiben, wie sie waren: weniger Rest hat gewonnen', () => {
    // Früher ging es nach dem Limit direkt mit dem nächsten Leg weiter
    const old = [v(0, 100), v(1, 60), v(0, 100), v(1, 60), v(1, 140), v(0, 60)]
    const view = replay(M, 0, old, SIDES)
    expect(view.legs[0].winner).toBe(0)
    expect(view.legs[0].limit).toBe(true)
    expect(view.legs[0].bull).toBeUndefined()
    expect(view.legsWonTotal).toEqual([1, 0])
    expect(view.remaining).toEqual([441, 361])
    expect(view.needsBull).toBe(false)
  })

  it('zählt die übrigen Aufnahmen und wartet nicht auf die Seite, die schon fertig ist', () => {
    const view = replay(M, 0, [v(0, 100), v(1, 60), v(0, 100)], SIDES)
    expect(visitsLeft(view)).toEqual([0, 1])
    expect(view.turn).toBe(1)
    expect(view.legs[0].winner).toBeNull()
  })

  it('bei gleichem Rest entscheidet der Bull-Wurf', () => {
    const tied = [v(0, 100), v(1, 100), v(0, 60), v(1, 60)]
    const view = replay(M, 0, tied, SIDES)
    expect(view.needsBull).toBe(true)
    expect(view.turn).toBeNull()
    expect(view.currentPlayer).toBeNull()
    expect(view.legs[0].winner).toBeNull()

    const after = replay(M, 0, [...tied, v(1, 0, { d: 0, bull: true })], SIDES)
    expect(after.needsBull).toBe(false)
    expect(after.legs[0].winner).toBe(1)
    expect(after.legs[0].bull).toBe(true)
    expect(after.legsWonTotal).toEqual([0, 1])
  })

  it('ein Bull-Wurf zur falschen Zeit zählt nicht', () => {
    const view = replay(M, 0, [v(0, 100), v(1, 0, { d: 0, bull: true }), v(1, 60)], SIDES)
    expect(view.legs[0].winner).toBeNull()
    expect(view.remaining).toEqual([401, 441])
  })

  it('ein Checkout vor dem Limit beendet das Leg wie immer', () => {
    const view = replay({ ...M, startScore: 301 }, 0, [v(0, 180), v(1, 60), v(0, 121, { c: true, dd: 1 })], SIDES)
    expect(view.legs[0].winner).toBe(0)
    expect(view.legs[0].limit).toBeUndefined()
  })

  it('ohne Limit geht ein Leg beliebig lange', () => {
    const many = Array.from({ length: 40 }, (_, i) => v((i % 2) as Side, 0))
    const view = replay({ ...M, maxDarts: 0 }, 0, many, SIDES)
    expect(view.legs[0].winner).toBeNull()
    expect(visitsLeft(view)).toBeNull()
  })

  it('Statistik: der Bull-Wurf ist keine Aufnahme, ein Limit-Leg ist kein „bestes Leg“', () => {
    const visits = [v(0, 100), v(1, 100), v(0, 60), v(1, 60), v(1, 0, { d: 0, bull: true })]
    const view = replay(M, 0, visits, SIDES)
    const line = emptyLine('ben', 'Ben')
    addMatch(line, view, 1, null, false)
    expect(line.darts).toBe(6)
    expect(line.legsWon).toBe(1)
    expect(line.bestLeg).toBeNull()
  })
})

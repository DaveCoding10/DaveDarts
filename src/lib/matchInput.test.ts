import { describe, expect, it } from 'vitest'
import { replay } from '../domain/match'
import { createTournament, deriveTournament, throwOrder } from '../domain/tournament'
import type { MatchSettings, Visit } from '../domain/types'
import { enterScore, finishLabels, legStories, matchTitle, sideStats, throwSequence, winnerGoesTo } from './matchInput'

const S: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 3, bestOfSets: 1 }
const v = (s: 0 | 1, p: string, pts: number, extra: Partial<Visit> = {}): Visit => ({ s, p, pts, th: pts, d: 3, dd: 0, ...extra })

describe('Aufnahme eintippen', () => {
  it('trägt normale Aufnahmen direkt ein', () => {
    expect(enterScore(501, 60, 'double')).toEqual({ kind: 'commit', visit: { pts: 60, th: 60, d: 3, dd: 0, b: undefined } })
  })
  it('lehnt unmögliche Punktzahlen ab', () => {
    expect(enterScore(501, 179, 'double')).toEqual({ kind: 'error', error: '179 kann man mit 3 Darts nicht werfen' })
  })
  it('fragt beim Checkout nach Dart-Nummer und Doppel – ab dem frühestmöglichen Dart', () => {
    expect(enterScore(87, 87, 'double')).toEqual({ kind: 'checkout', thrown: 87, minDarts: 2, askDoubles: true })
    expect(enterScore(141, 141, 'double')).toEqual({ kind: 'checkout', thrown: 141, minDarts: 3, askDoubles: true })
    expect(enterScore(40, 40, 'straight')).toEqual({ kind: 'checkout', thrown: 40, minDarts: 1, askDoubles: false })
  })
  it('fragt bei einem Rest auf Doppel nach den Darts aufs Doppel, auch wenn überworfen', () => {
    expect(enterScore(32, 20, 'double')).toEqual({ kind: 'doubles', thrown: 20, bust: false })
    expect(enterScore(32, 40, 'double')).toEqual({ kind: 'doubles', thrown: 40, bust: true })
    expect(enterScore(301, 60, 'double').kind).toBe('commit')
  })
})

describe('Spielbildschirm-Hilfen', () => {
  it('zeigt Finish-Wege nur, wenn der Rest checkbar ist', () => {
    expect(finishLabels(141, 'double')).toEqual(['T20', 'T15', 'D18'])
    expect(finishLabels(50, 'double')).toEqual(['Bull'])
    expect(finishLabels(169, 'double')).toBeNull()
    expect(finishLabels(40, 'double', false)).toBeNull()
  })
  it('Wurfreihenfolge im Doppel: abwechselnd die Teams', () => {
    expect(throwSequence([['emil', 'fritz'], ['anna', 'ben']], 1)).toEqual(['anna', 'emil', 'ben', 'fritz'])
    expect(throwSequence([['a'], ['b']], 0)).toEqual(['a', 'b'])
  })
  it('eigene Wurfreihenfolge gilt nur, wenn sie zu den Spielern passt', () => {
    expect(throwOrder(['a', 'b'], ['b', 'a'])).toEqual(['b', 'a'])
    expect(throwOrder(['a', 'b'], ['b', 'x'])).toEqual(['a', 'b'])
    expect(throwOrder(['a', 'b'], undefined)).toEqual(['a', 'b'])
  })
  it('Statistik und Leg-Verlauf am Spielende', () => {
    const visits: Visit[] = []
    for (const leg of [0, 1]) {
      visits.push(v(0, 'a', 180), v(1, 'b', 60), v(0, 'a', 180), v(1, 'b', 60), v(0, 'a', 141, { c: true, dd: 1 }))
      void leg
    }
    const view = replay(S, 0, visits, [['a'], ['b']])
    expect(view.finished).toBe(true)
    const a = sideStats(view, 0)
    expect(a.t180).toBe(4)
    expect(a.avg).toBeCloseTo(167)
    expect(a.doubleRate).toBe(1)
    expect(sideStats(view, 1).doubleRate).toBeNull()
    expect(legStories(view)).toEqual([
      { index: 0, set: null, winner: 0, player: 'a', finish: 141, darts: 9 },
      { index: 1, set: null, winner: 0, player: 'a', finish: 141, darts: 9 },
    ])
  })
  it('Überschrift und nächstes K.O.-Spiel', () => {
    const players = ['A', 'B', 'C', 'D'].map((n) => ({ id: n, name: n }))
    const t = createTournament({
      name: 'T',
      date: '2027-01-02',
      mode: 'single',
      players,
      participants: players.map((p) => ({ id: p.id, name: p.name, playerIds: [p.id] })),
      settings: { format: 'ko', match: S, thirdPlace: false, groupCount: 1, qualifiersPerGroup: 1, startRule: 'bull', inputMode: 'visit', boards: 1 },
    })
    const tv = deriveTournament(t, {})
    const semi = tv.matches.find((m) => m.plan.round === 0)!
    expect(matchTitle(t, semi)).toBe('Halbfinale 1')
    expect(winnerGoesTo(tv, semi.plan.id)?.plan.label).toBe('Finale')
  })
})

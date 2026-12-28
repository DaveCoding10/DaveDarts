import { describe, expect, it } from 'vitest'
import { createTournament, deriveTournament, makeTeams } from '../domain/tournament'
import type { MatchSettings, Player, TournamentSettings } from '../domain/types'
import { matchResult, matchTag, scheduleSections, slotName } from './schedule'

const M501: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 3, bestOfSets: 1 }
const base: TournamentSettings = {
  format: 'groups',
  match: M501,
  thirdPlace: false,
  groupCount: 3,
  qualifiersPerGroup: 2,
  startRule: 'first',
  inputMode: 'visit',
  boards: 2,
}

const ps: Player[] = Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, name: `P${i}` }))
const pairs = Array.from({ length: 12 }, (_, i) => [ps[2 * i], ps[2 * i + 1]] as [Player, Player])
const make = (over: Partial<TournamentSettings> = {}) =>
  deriveTournament(createTournament({ name: 'T', date: '2027-01-02', mode: 'team', players: ps, participants: makeTeams(pairs), settings: { ...base, ...over } }, 't'), {})

describe('Spielplan', () => {
  it('teilt in Spieltage und K.O.-Runden', () => {
    const tv = make()
    const s = scheduleSections(tv)
    expect(s.map((x) => x.title)).toEqual(['Spieltag 1', 'Spieltag 2', 'Spieltag 3', 'Viertelfinale', 'Halbfinale', 'Finale'])
    expect(s[0].matches).toHaveLength(6)
    expect(s[0].total).toBe(6)
    // 6 Teams im Viertelfinale: zwei Freilose zählen nicht als Spiel
    expect(s[3].matches).toHaveLength(4)
    expect(s.reduce((n, x) => n + x.total, 0)).toBe(tv.total)
  })

  it('filtert nach Gruppe und K.O.-Runde', () => {
    const tv = make()
    const a = scheduleSections(tv, { group: 'g0' })
    expect(a.map((x) => x.title)).toEqual(['Spieltag 1', 'Spieltag 2', 'Spieltag 3'])
    expect(a.every((x) => x.matches.length === 2)).toBe(true)
    expect(scheduleSections(tv, 'ko').map((x) => x.title)).toEqual(['Viertelfinale', 'Halbfinale', 'Finale'])
  })

  it('setzt das Spiel um Platz 3 vor das Finale', () => {
    const tv = make({ thirdPlace: true, groupCount: 2 })
    expect(scheduleSections(tv, 'ko').map((x) => x.title)).toEqual(['Halbfinale', 'Spiel um Platz 3', 'Finale'])
  })

  it('benennt Spiele und offene Plätze', () => {
    const tv = make()
    const group = tv.matches.find((m) => m.plan.stage === 'group')!
    expect(matchTag(tv, group)).toBe('A')
    const ko = tv.matches.filter((m) => m.plan.stage === 'ko')
    expect(matchTag(tv, ko[0])).toBe('VF1')
    expect(matchTag(tv, ko[ko.length - 1])).toBe('F')
    expect(slotName(tv, ko[0].a, ko[0].plan.a)).toBe('1. Gruppe A')
    const final = ko[ko.length - 1]
    expect(slotName(tv, final.a, final.plan.a)).toBe('Sieger Halbfinale 1')
    expect(matchResult(group)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { createTournament, deriveTournament } from '../domain/tournament'
import type { MatchSettings, MatchState, Visit } from '../domain/types'
import { callerText, eventMs, inKoPhase, koBlocks, lastOnBoard, newEvents, resultLine, snapshot, trimQueue, type LiveEvent } from './live'

const S: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 3, bestOfSets: 1 }
const v = (s: 0 | 1, p: string, pts: number, extra: Partial<Visit> = {}): Visit => ({ s, p, pts, th: pts, d: 3, dd: 0, ...extra })

/** Ein Leg, das Seite 0 mit 180, 180, 141 gewinnt */
const leg = (a: string, b: string): Visit[] => [v(0, a, 180), v(1, b, 60), v(0, a, 180), v(1, b, 60), v(0, a, 141, { c: true, dd: 1 })]

function koTournament(boards = 2) {
  const players = ['A', 'B', 'C', 'D'].map((n) => ({ id: n, name: n }))
  return createTournament({
    name: 'T',
    date: '2027-01-02',
    mode: 'single',
    players,
    participants: players.map((p) => ({ id: p.id, name: p.name, playerIds: [p.id] })),
    settings: { format: 'ko', match: S, thirdPlace: true, groupCount: 1, qualifiersPerGroup: 1, startRule: 'bull', inputMode: 'visit', boards },
  })
}

const state = (id: string, visits: Visit[], board: number, updatedAt = 1): MatchState => ({ id, tid: 'T', startSide: 0, visits, board, updatedAt })

describe('Live-Übersicht', () => {
  it('meldet 180er, hohe Finishes und Spielende – aber nichts beim ersten Öffnen', () => {
    const t = koTournament()
    const semi = t.plan.find((p) => p.round === 0)!
    const tv0 = deriveTournament(t, { [semi.id]: state(semi.id, [], 1) })
    const a = tv0.byId[semi.id].a!
    const b = tv0.byId[semi.id].b!
    const before = snapshot(tv0)

    const one = deriveTournament(t, { [semi.id]: state(semi.id, [v(0, a, 180)], 1) })
    expect(newEvents(before, one).map((e) => [e.kind, e.sub])).toEqual([['180', `${a} · Board 1`]])
    // Unbekanntes Spiel (z. B. beim Öffnen der Seite): keine Einblendung
    expect(newEvents({}, one)).toEqual([])

    const full = deriveTournament(t, { [semi.id]: state(semi.id, [...leg(a, b), ...leg(a, b)], 1) })
    const events = newEvents(snapshot(one), full)
    expect(events.map((e) => e.kind)).toEqual(['180', 'finish', '180', '180', 'finish', 'match'])
    expect(events.at(-1)).toMatchObject({ big: '2:0', title: `${a} gewinnt`, sub: `gegen ${b} · Board 1` })
    // Rücknahme: keine Einblendung
    expect(newEvents(snapshot(full), one)).toEqual([])
  })

  it('meldet auch jede Aufnahme ab 100 und jeden Checkout', () => {
    const t = koTournament()
    const semi = t.plan.find((p) => p.round === 0)!
    const tv0 = deriveTournament(t, { [semi.id]: state(semi.id, [], 1) })
    const a = tv0.byId[semi.id].a!
    const b = tv0.byId[semi.id].b!
    const visits = [v(0, a, 140), v(1, b, 99), v(0, a, 100), v(1, b, 0, { b: true, th: 120 }), v(0, a, 125), v(1, b, 60), v(0, a, 136, { c: true, dd: 1, ds: ['T20', 'T20', 'D8'] })]
    const tv = deriveTournament(t, { [semi.id]: state(semi.id, visits, 1) })
    const events = newEvents(snapshot(tv0), tv)
    expect(events.map((e) => [e.kind, e.big, e.title])).toEqual([
      ['score', '140', 'One hundred and forty!'],
      ['score', '100', 'One hundred!'],
      ['score', '125', 'One hundred and twenty-five!'],
      ['finish', '136', 'High Finish'],
    ])
    expect(events[3].sub).toBe(`${a} checkt 136 mit T20 · T20 · D8 · Board 1`)
    // Kleines Finish: „Checkout“
    const small = deriveTournament(t, { [semi.id]: state(semi.id, [...visits.slice(0, 6), v(0, a, 32, { c: true, dd: 1 })], 1) })
    const co = newEvents(snapshot(deriveTournament(t, { [semi.id]: state(semi.id, visits.slice(0, 6), 1) })), small)
    expect(co.map((e) => [e.kind, e.big, e.title, e.sub])).toEqual([['checkout', '32', 'Checkout', `${a} checkt 32 · Board 1`]])
  })

  it('spricht Aufnahmen wie der Caller und kürzt die Warteschlange', () => {
    expect([100, 101, 119, 120, 140, 171, 177].map(callerText)).toEqual([
      'One hundred!',
      'One hundred and one!',
      'One hundred and nineteen!',
      'One hundred and twenty!',
      'One hundred and forty!',
      'One hundred and seventy-one!',
      'One hundred and seventy-seven!',
    ])
    const e = (id: string, kind: LiveEvent['kind']): LiveEvent => ({ id, kind, big: '', title: '', sub: '' })
    const q = [e('1', 'score'), e('2', '180'), e('3', 'score'), e('4', 'checkout'), e('5', 'match'), e('6', 'score'), e('7', 'finish'), e('8', 'score')]
    // Die gerade sichtbare bleibt, dann fallen die ältesten kleinen weg
    expect(trimQueue(q).map((x) => x.id)).toEqual(['1', '2', '5', '6', '7', '8'])
    // Nur noch wichtige übrig: dann fällt die älteste wartende weg
    expect(trimQueue(q, 3).map((x) => x.id)).toEqual(['1', '5', '7'])
    expect(eventMs(e('x', 'match'))).toBe(7000)
    expect(eventMs(e('x', '180'))).toBe(5000)
    expect(eventMs(e('x', 'score'))).toBe(3500)
    expect(eventMs(e('x', 'score'), 3)).toBe(2500)
  })

  it('kennt das letzte Ergebnis auf einem Board', () => {
    const t = koTournament()
    const [s1, s2] = t.plan.filter((p) => p.round === 0)
    const tv0 = deriveTournament(t, {})
    const m1 = tv0.byId[s1.id]
    const m2 = tv0.byId[s2.id]
    const tv = deriveTournament(t, {
      [s1.id]: state(s1.id, [...leg(m1.a!, m1.b!), ...leg(m1.a!, m1.b!)], 1, 5),
      [s2.id]: state(s2.id, [...leg(m2.a!, m2.b!), ...leg(m2.a!, m2.b!)], 1, 9),
    })
    expect(lastOnBoard(tv, 1)?.plan.id).toBe(s2.id)
    expect(lastOnBoard(tv, 2)).toBeNull()
    expect(resultLine(tv, tv.byId[s1.id])).toBe(`${m1.a} 2:0 ${m1.b}`)
  })

  it('zeigt in der K.O.-Runde die laufende Runde und alles danach', () => {
    const t = koTournament()
    const tv0 = deriveTournament(t, {})
    expect(inKoPhase(tv0)).toBe(true)
    expect(koBlocks(tv0).map((b) => [b.title, b.current, b.matches.length])).toEqual([
      ['Halbfinale', true, 2],
      ['Spiel um Platz 3', false, 1],
      ['Finale', false, 1],
    ])
    // Halbfinale fertig: Halbfinale bleibt mit Ergebnissen stehen, das Finale ist dran
    const states: Record<string, MatchState> = {}
    for (const p of t.plan.filter((x) => x.round === 0)) {
      const m = tv0.byId[p.id]
      states[p.id] = state(p.id, [...leg(m.a!, m.b!), ...leg(m.a!, m.b!)], 1)
    }
    const tv = deriveTournament(t, states)
    expect(koBlocks(tv).map((b) => [b.title, b.current])).toEqual([
      ['Halbfinale', false],
      ['Spiel um Platz 3', true],
      ['Finale', true],
    ])
  })

  it('Gruppenturnier: K.O.-Phase erst, wenn alle Gruppenspiele fertig sind', () => {
    const players = ['A', 'B', 'C', 'D'].map((n) => ({ id: n, name: n }))
    const t = createTournament({
      name: 'G',
      date: '2027-01-02',
      mode: 'single',
      players,
      participants: players.map((p) => ({ id: p.id, name: p.name, playerIds: [p.id] })),
      settings: { format: 'groups', match: S, thirdPlace: false, groupCount: 1, qualifiersPerGroup: 2, startRule: 'bull', inputMode: 'visit', boards: 1 },
    })
    expect(inKoPhase(deriveTournament(t, {}))).toBe(false)
  })
})

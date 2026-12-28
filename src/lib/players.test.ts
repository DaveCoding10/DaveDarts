import { describe, expect, it } from 'vitest'
import { createTournament, deriveTournament } from '../domain/tournament'
import type { MatchSettings, RosterPlayer, Tournament, Visit } from '../domain/types'
import { cropBox, clampCrop, videoCrop } from './photo'
import { buildRoster, cardLine, findByName, photoIndex, playerSummaries, toSaved } from './players'

const S: MatchSettings = { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 1, bestOfSets: 1 }

function tournament(id: string, date: string, names: string[], pots: Record<string, number> = {}): Tournament {
  const players = names.map((n) => ({ id: 'p-' + n.toLowerCase(), name: n, ...(pots[n] ? { pot: pots[n] } : {}) }))
  return createTournament(
    {
      name: id,
      date,
      mode: 'single',
      players,
      participants: players.map((p) => ({ id: p.id, name: p.name, playerIds: [p.id] })),
      settings: { format: 'ko', match: S, thirdPlace: false, groupCount: 1, qualifiersPerGroup: 1, startRule: 'bull', inputMode: 'visit', boards: 1 },
    },
    id,
  )
}

const saved = (id: string, name: string, extra: Partial<RosterPlayer> = {}): RosterPlayer => ({ id, name, createdAt: 1, updatedAt: 1, ...extra })

describe('Spielerliste', () => {
  it('führt gespeicherte Spieler und Spieler aus Turnieren zusammen – einmal pro Name', () => {
    const t = tournament('T1', '2026-01-02', ['Anna', 'Ben', 'Carla'], { Ben: 2 })
    const list = buildRoster([saved('p-anna', 'Anna', { photo: 'data:x' }), saved('p-x', 'carla ')], [t])
    expect(list.map((e) => [e.id, e.name, !!e.saved, e.pot])).toEqual([
      ['p-anna', 'Anna', true, 0],
      ['p-ben', 'Ben', false, 2],
      ['p-x', 'carla ', true, 0],
    ])
    expect(findByName(list, '  BEN ')?.id).toBe('p-ben')
    expect(findByName(list, 'Ben', 'p-ben')).toBeUndefined()
  })

  it('speichert einen bisher nur bekannten Spieler mit derselben ID und ohne leere Felder', () => {
    const [ben] = buildRoster([], [tournament('T1', '2026-01-02', ['Ben'], { Ben: 2 })])
    const p = toSaved(ben, { photo: '' }, 5)
    expect(p).toEqual({ id: 'p-ben', name: 'Ben', pot: 2, createdAt: 5, updatedAt: 5 })
    expect(toSaved({ ...ben, saved: p }, { hidden: true }, 9)).toEqual({ ...p, hidden: true, updatedAt: 9 })
  })

  it('findet Fotos auch unter einem alten Namen über die ID', () => {
    const old = tournament('T0', '2025-01-02', ['Benni'])
    old.players[0].id = 'p-ben'
    const index = photoIndex([saved('p-ben', 'Ben', { photo: 'data:ben' })], [old])
    expect(index.get('ben')).toBe('data:ben')
    expect(index.get('benni')).toBe('data:ben')
    expect(index.get('anna')).toBeUndefined()
  })

  it('zählt Turniere, Titel und Ergebnisse je Spieler', () => {
    const t = tournament('T1', '2026-01-02', ['Anna', 'Ben'])
    const final = t.plan[0]
    const a = 'p-anna'
    const v = (s: 0 | 1, p: string, pts: number, c = false): Visit => ({ s, p, pts, th: pts, d: 3, dd: c ? 1 : 0, ...(c ? { c: true } : {}) })
    const visits = [v(0, a, 180), v(1, 'p-ben', 60), v(0, a, 180), v(1, 'p-ben', 60), v(0, a, 141, true)]
    // Wer auf Seite 0 steht, entscheidet die Auslosung – Würfe passend zuordnen
    const tv0 = deriveTournament(t, {})
    const sideA = tv0.byId[final.id].a === a ? 0 : 1
    const fixed = visits.map((x) => ({ ...x, s: (x.p === a ? sideA : 1 - sideA) as 0 | 1 }))
    const tv = deriveTournament(t, { [final.id]: { id: final.id, tid: 'T1', startSide: sideA as 0 | 1, visits: fixed, updatedAt: 1 } })
    const roster = buildRoster([], [t])
    const sum = playerSummaries([tv], roster)
    expect(sum[a].tournaments).toBe(1)
    expect(sum[a].titles).toBe(1)
    expect(sum[a].line.t180).toBe(2)
    expect(sum[a].history[0]).toMatchObject({ name: 'T1', result: 'Turniersieg', win: true, running: false })
    expect(sum['p-ben'].history[0].result).toBe('Finale')
    expect(cardLine(sum[a])).toBe('Ø 167,00 · 1 Turn.')
    expect(cardLine(undefined)).toBe('Neu dabei')
  })
})

describe('Fotoausschnitt', () => {
  it('nimmt den größten 4:5-Ausschnitt und bleibt im Bild', () => {
    expect(cropBox(1000, 1000, { zoom: 1, cx: 0.5, cy: 0.5, rot: 0 })).toEqual({ x: 100, y: 0, w: 800, h: 1000 })
    // Querformat, ganz nach rechts gezogen
    expect(cropBox(2000, 1000, { zoom: 1, cx: 1, cy: 0.5, rot: 0 })).toEqual({ x: 1200, y: 0, w: 800, h: 1000 })
    // gedreht: aus 2000 × 1000 wird 1000 × 2000
    expect(cropBox(2000, 1000, { zoom: 2, cx: 0.5, cy: 0, rot: 90 })).toEqual({ x: 250, y: 0, w: 500, h: 625 })
    const c = clampCrop(1000, 1000, { zoom: 9, cx: 0, cy: 1, rot: 0 })
    expect(c.zoom).toBe(4)
    expect(c.cx).toBeCloseTo(0.1)
    expect(c.cy).toBeCloseTo(0.875)
  })

  it('rechnet den Sucherrahmen in Kamerapixel um', () => {
    // 1920 × 1080 im Sucher 800 × 600: Faktor 600/1080, Rahmen 360 × 450
    const b = videoCrop(1920, 1080, 800, 600, { w: 360, h: 450 })
    expect(b.w).toBeCloseTo(648)
    expect(b.h).toBeCloseTo(810)
    expect(b.x).toBeCloseTo(636)
    expect(b.y).toBeCloseTo(135)
    expect(videoCrop(1920, 1080, 800, 600, { w: 360, h: 450 }, 2).w).toBeCloseTo(324)
  })
})

import { describe, expect, it } from 'vitest'
import { ALL_CLIPS, clipStarts, clipsFor } from './ansager'
import ENDS from './ansager.json'
import type { LiveEvent } from './live'

const ev = (kind: LiveEvent['kind'], big: string): LiveEvent => ({ id: kind + big, kind, big, title: '', sub: '' })
const ends: Record<string, number> = ENDS
/** Die Dateien in public/ansager/ */
const files = new Set(Object.keys(import.meta.glob('../../public/ansager/*.mp3', { query: '?url' })).map((f) => f.split('/').pop()))

describe('Ansager-Aufnahmen', () => {
  it('gehören zu Aufnahmen ab 100 und High Finishes, sonst gibt es keine', () => {
    expect(clipsFor(ev('180', '180'))).toEqual(['180'])
    expect(clipsFor(ev('score', '100'))).toEqual(['100'])
    expect(clipsFor(ev('score', '141'))).toEqual(['141'])
    expect(clipsFor(ev('finish', '136'))).toEqual(['136', 'game-shot'])
    expect(clipsFor(ev('finish', '170'))).toEqual(['170', 'game-shot'])
    expect(clipsFor(ev('checkout', '40'))).toBeNull()
    expect(clipsFor(ev('score', '99'))).toBeNull()
    expect(clipsFor(ev('match', '2:1'))).toBeNull()
  })

  it('„Game shot!“ setzt ein, wo die Stimme der Zahl endet', () => {
    const [a, b] = clipStarts(['136', 'game-shot'])
    expect(a).toBe(0)
    expect(b).toBe(ends['136'])
    expect(b).toBeGreaterThan(1.5)
    expect(b).toBeLessThan(3.2)
  })

  it('jede mögliche Ansage liegt als Datei vor und hat ihr Ende', () => {
    const needed = new Set<string>()
    for (let n = 100; n <= 180; n++) for (const c of clipsFor(ev(n === 180 ? '180' : 'score', String(n))) ?? []) needed.add(c)
    for (let n = 100; n <= 170; n++) for (const c of clipsFor(ev('finish', String(n))) ?? []) needed.add(c)
    needed.add('game-on')
    expect(new Set(ALL_CLIPS)).toEqual(needed)
    expect(ALL_CLIPS).toHaveLength(83)
    expect(files.size).toBe(83)
    for (const c of ALL_CLIPS) {
      expect(files.has(`${c}.mp3`), c).toBe(true)
      expect(ends[c], c).toBeGreaterThan(0.8)
    }
  })
})

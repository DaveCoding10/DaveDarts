import { describe, expect, it } from 'vitest'
import type { LiveEvent } from './live'
import { toneFor } from './tones'

const ev = (kind: LiveEvent['kind'], big: string): LiveEvent => ({ id: kind + big, kind, big, title: '', sub: '' })

describe('Töne am Fernseher', () => {
  it('klingen bei jeder Aufnahme ab 100 – größer ab 140, bei 180 und beim High Finish', () => {
    expect(toneFor(ev('score', '100'))).toBe('t100')
    expect(toneFor(ev('score', '139'))).toBe('t100')
    expect(toneFor(ev('score', '140'))).toBe('t140')
    expect(toneFor(ev('score', '177'))).toBe('t140')
    expect(toneFor(ev('180', '180'))).toBe('t180')
    expect(toneFor(ev('finish', '121'))).toBe('finish')
  })

  it('bleiben still bei kleinen Checkouts und am Spielende', () => {
    expect(toneFor(ev('checkout', '32'))).toBeNull()
    expect(toneFor(ev('match', '2:1'))).toBeNull()
  })
})

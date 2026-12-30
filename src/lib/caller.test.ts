import { describe, expect, it } from 'vitest'
import { callFor, pickVoice } from './caller'
import type { LiveEvent } from './live'

const ev = (kind: LiveEvent['kind'], big: string): LiveEvent => ({ id: kind + big, kind, big, title: '', sub: '' })
const texts = (e: LiveEvent) => callFor(e)?.map((p) => p.text) ?? null

describe('Ansager am Fernseher', () => {
  it('ruft Aufnahmen ab 100 aus wie ein Caller: erst „One hundred“, dann gedehnt der Rest', () => {
    expect(texts(ev('score', '100'))).toEqual(['One hundred!'])
    expect(texts(ev('score', '140'))).toEqual(['One hundred', 'and forty!'])
    expect(texts(ev('score', '125'))).toEqual(['One hundred', 'and twenty-five!'])
    expect(texts(ev('score', '113'))).toEqual(['One hundred', 'and thirteen!'])
    expect(texts(ev('180', '180'))).toEqual(['One hundred', 'and eighty!'])
    // Der Rest wird langsamer gesprochen als „One hundred“, die 180 am langsamsten
    const [a, b] = callFor(ev('score', '140'))!
    expect(b.rate).toBeLessThan(a.rate)
    expect(callFor(ev('180', '180'))![1].rate).toBeLessThan(b.rate)
  })

  it('sagt beim High Finish „Game shot!“ und schweigt bei allem anderen', () => {
    expect(texts(ev('finish', '136'))).toEqual(['One hundred', 'and thirty-six!', 'Game shot!'])
    expect(texts(ev('checkout', '32'))).toBeNull()
    expect(texts(ev('match', '2:1'))).toBeNull()
  })

  it('nimmt am liebsten eine britische Männerstimme, sonst irgendeine englische, nie eine deutsche', () => {
    const v = (name: string, lang: string) => ({ name, lang })
    expect(pickVoice([v('Anna', 'de-DE'), v('Samantha', 'en-US'), v('Daniel', 'en-GB')])?.name).toBe('Daniel')
    expect(pickVoice([v('Google Deutsch', 'de-DE'), v('Google US English', 'en-US'), v('Google UK English Male', 'en-GB')])?.name).toBe('Google UK English Male')
    expect(pickVoice([v('Kate', 'en-GB'), v('Samantha', 'en-US')])?.name).toBe('Kate')
    expect(pickVoice([v('Samantha', 'en_US')])?.name).toBe('Samantha')
    expect(pickVoice([v('Anna', 'de-DE'), v('Helena', 'de-AT')])).toBeNull()
    expect(pickVoice([])).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { syncShow } from './sync'

const base = { online: true, live: true, pending: 0, since: null, settledAt: null, waited: 0 }

describe('Anzeige der Übertragung', () => {
  it('sagt nichts, solange alles schnell ankommt', () => {
    expect(syncShow(base, 1000)).toBeNull()
    expect(syncShow({ ...base, pending: 1, since: 900 }, 1000)).toBeNull()
    // lokal (ohne Firebase) nie
    expect(syncShow({ ...base, live: false, online: false }, 1000)).toBeNull()
  })

  it('meldet Offline, langsames Übertragen und danach kurz „Alles übertragen“', () => {
    expect(syncShow({ ...base, online: false }, 0)?.long).toBe('Offline – Würfe werden gespeichert und nachgeschickt')
    expect(syncShow({ ...base, online: false, pending: 3, since: 0 }, 0)?.long).toBe('Offline – 3 Änderungen warten, wird nachgeschickt')
    expect(syncShow({ ...base, pending: 2, since: 0 }, 3500)?.tone).toBe('slow')
    expect(syncShow({ ...base, settledAt: 10000, waited: 8000 }, 11000)?.long).toBe('Alles übertragen')
    expect(syncShow({ ...base, settledAt: 10000, waited: 8000 }, 13500)).toBeNull()
    // Hat es nicht lange gewartet, gibt es auch keine Entwarnung
    expect(syncShow({ ...base, settledAt: 10000, waited: 200 }, 10500)).toBeNull()
  })
})

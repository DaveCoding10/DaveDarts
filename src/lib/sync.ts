// Anzeige der Übertragung: Offline, „Wird übertragen …“, „Alles übertragen“

/** Ab so langer Wartezeit zeigt die Anzeige „Wird übertragen …“ */
const SLOW_MS = 3000
/** So lange steht danach „Alles übertragen“ */
const DONE_MS = 3000

export type SyncShow = { tone: 'off' | 'slow' | 'done'; short: string; long: string } | null

/** Was die Anzeige gerade sagt (null = nichts zu sagen) */
export function syncShow(s: { online: boolean; live: boolean; pending: number; since: number | null; settledAt: number | null; waited: number }, now: number): SyncShow {
  if (!s.live) return null
  const n = s.pending
  if (!s.online)
    return {
      tone: 'off',
      short: 'Offline',
      long: n ? `Offline – ${n === 1 ? '1 Änderung wartet' : `${n} Änderungen warten`}, wird nachgeschickt` : 'Offline – Würfe werden gespeichert und nachgeschickt',
    }
  if (n && s.since !== null && now - s.since >= SLOW_MS) return { tone: 'slow', short: 'Überträgt …', long: 'Wird übertragen …' }
  if (!n && s.settledAt !== null && s.waited >= SLOW_MS && now - s.settledAt < DONE_MS) return { tone: 'done', short: 'Übertragen', long: 'Alles übertragen' }
  return null
}

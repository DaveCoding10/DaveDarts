import { useCallback, useEffect, useState } from 'react'
import { koQualify } from '../../domain/tournament'
import type { ID, Player, TournamentMode, TournamentSettings } from '../../domain/types'
import { todayIso } from '../../lib/format'

/** Entwurf eines neuen Turniers. Wird im Browser gespeichert, damit nichts verloren geht. */
export interface Draft {
  v: 1
  step: number
  name: string
  date: string
  mode: TournamentMode
  /** Zweier-Teams aus zwei Lostöpfen (stärker / schwächer) */
  twoPots: boolean
  /** ausgewählte Spieler → Topf (1 oder 2; ohne Töpfe immer 1) */
  picks: Record<ID, number>
  /** neu angelegte Spieler, die es in früheren Turnieren noch nicht gab */
  added: Player[]
  settings: TournamentSettings
  /** feste Teams (nur Zweier): je zwei Spieler, die nicht zugelost werden */
  fixed?: [ID, ID][]
  /** gezogene Lose (Spieler-IDs) in Reihenfolge */
  drawn: ID[]
  /** Testturnier: zählt nicht für die Statistiken (fehlt = zählt) */
  noStats?: boolean
}

const KEY = 'davedarts:neues-turnier'

/** Namensvorschlag nach Jahreszeit, z. B. „Neujahrsturnier 2027“. */
export function suggestName(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m) return 'Turnier'
  if ((m === 1 && d <= 15) || (m === 12 && d >= 27)) return `Neujahrsturnier ${m === 12 ? y + 1 : y}`
  if (m === 12) return `Weihnachtsturnier ${y}`
  if (m >= 3 && m <= 4) return `Osterturnier ${y}`
  if (m >= 6 && m <= 8) return `Sommerturnier ${y}`
  if (m >= 9 && m <= 11) return `Herbstcup ${y}`
  return `Turnier ${y}`
}

export function defaultSettings(): TournamentSettings {
  return {
    format: 'groups',
    match: { startScore: 501, inMode: 'straight', outMode: 'double', bestOfLegs: 3, bestOfSets: 1, maxDarts: 60 },
    thirdPlace: false,
    groupCount: 2,
    qualifiersPerGroup: 2,
    koSize: 4,
    startRule: 'bull',
    inputMode: 'visit',
    boards: 2,
  }
}

export function defaultDraft(): Draft {
  const date = todayIso()
  return { v: 1, step: 0, name: suggestName(date), date, mode: 'team', twoPots: true, picks: {}, added: [], settings: defaultSettings(), drawn: [] }
}

function load(): Draft {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as Draft
      if (d && d.v === 1 && d.settings && d.picks) {
        const base = defaultSettings()
        return { ...defaultDraft(), ...d, settings: { ...base, ...d.settings, match: { ...base.match, ...d.settings.match } } }
      }
    }
  } catch {
    // kaputter Entwurf: neu anfangen
  }
  return defaultDraft()
}

/** Felder, nach deren Änderung eine angefangene Auslosung nicht mehr passt */
const RESETS_DRAW: (keyof Draft)[] = ['mode', 'twoPots', 'picks', 'added', 'settings', 'fixed']

export function useDraft(): [Draft, (patch: Partial<Draft>) => void, () => void] {
  const [draft, setDraft] = useState<Draft>(load)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(draft))
    } catch {
      // Speicher voll oder gesperrt: dann eben ohne Entwurf
    }
  }, [draft])

  const update = useCallback((patch: Partial<Draft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch }
      if (!('drawn' in patch) && RESETS_DRAW.some((k) => k in patch)) next.drawn = []
      return next
    })
  }, [])

  const clear = useCallback(() => {
    try {
      localStorage.removeItem(KEY)
    } catch {
      // egal
    }
    setDraft(defaultDraft())
  }, [])

  return [draft, update, clear]
}

/** Gruppengrößen, wenn units Teilnehmer reihum auf groupCount Gruppen verteilt werden */
export function groupSizes(units: number, groupCount: number): number[] {
  const g = Math.max(1, groupCount)
  return Array.from({ length: g }, (_, i) => Math.floor(units / g) + (i < units % g ? 1 : 0))
}

/** Mögliche K.-o.-Runden nach der Gruppenphase (16 = Achtelfinale, 8 = Viertelfinale, 4 = Halbfinale), größte zuerst */
export function koOptions(units: number, groupCount: number): number[] {
  const sizes = groupSizes(units, groupCount)
  const fits = (size: number) => koQualify({ ...defaultSettings(), koSize: size }, sizes).size === size
  const big = [16, 8, 4].filter(fits)
  return big.length ? big : [2].filter(fits)
}

/** Passt Gruppen und K.-o.-Runde an die Zahl der Teilnehmer an. */
export function fitSettings(s: TournamentSettings, units: number): TournamentSettings {
  const maxGroups = Math.max(1, Math.floor(units / 2))
  const groupCount = Math.max(1, Math.min(s.groupCount, maxGroups))
  const minSize = Math.max(1, Math.floor(units / groupCount))
  const qualifiersPerGroup = Math.max(1, Math.min(s.qualifiersPerGroup, minSize))
  const options = koOptions(units, groupCount)
  const wanted = s.koSize ?? 4
  const koSize = options.includes(wanted) ? wanted : (options.find((o) => o < wanted) ?? options[options.length - 1] ?? 2)
  return { ...s, groupCount, qualifiersPerGroup, koSize }
}

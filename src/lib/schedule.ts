import { playOrder } from '../domain/boards'
import { bestOfRank, bestSlotName, koQualify, koRoundName, qualifyRule, type ResolvedMatch, type TournamentView } from '../domain/tournament'
import type { ID, Source } from '../domain/types'
import { bestOfLabel } from './format'

/** Abschnitt im Spielplan: ein Spieltag oder eine K.O.-Runde */
export interface ScheduleSection {
  key: string
  title: string
  matches: ResolvedMatch[]
  /** gespielte Spiele (ohne Freilose) */
  done: number
  /** zu spielende Spiele (ohne Freilose) */
  total: number
  live: number
  /** „Best of 5“, wenn die Runde eine eigene Länge hat */
  bestOf?: string
}

/** Filter im Spielplan: alle, eine Gruppe oder nur die K.O.-Runde */
export type ScheduleFilter = 'all' | 'ko' | { group: ID }

const isKo = (m: ResolvedMatch) => m.plan.stage === 'ko' || m.plan.stage === 'third'

function section(key: string, title: string, matches: ResolvedMatch[], tv?: TournamentView): ScheduleSection {
  const playable = matches.filter((m) => m.status !== 'bye')
  const own = tv && matches[0]?.settings
  const base = tv?.t.settings.match
  return {
    key,
    title,
    matches,
    bestOf: own && base && (own.bestOfLegs !== base.bestOfLegs || own.bestOfSets !== base.bestOfSets) ? bestOfLabel(own) : undefined,
    done: playable.filter((m) => m.status === 'done').length,
    total: playable.length,
    live: playable.filter((m) => m.status === 'live').length,
  }
}

/** Spielplan in Abschnitten: Spieltage der Gruppen/Liga, danach die K.O.-Runden. */
export function scheduleSections(tv: TournamentView, filter: ScheduleFilter = 'all'): ScheduleSection[] {
  const order = playOrder(tv.t)
  const pick = tv.matches
    .filter((m) => {
      if (filter === 'all') return true
      if (filter === 'ko') return isKo(m)
      return m.plan.groupId === filter.group
    })
    .sort((a, b) => order(a.plan) - order(b.plan))

  const out: ScheduleSection[] = []
  const days = [...new Set(pick.filter((m) => !isKo(m)).map((m) => m.plan.round))].sort((a, b) => a - b)
  for (const d of days)
    out.push(
      section(
        `day${d}`,
        `Spieltag ${d + 1}`,
        pick.filter((m) => !isKo(m) && m.plan.round === d),
      ),
    )

  const ko = tv.matches.filter((m) => m.plan.stage === 'ko')
  const rounds = [...new Set(pick.filter((m) => m.plan.stage === 'ko').map((m) => m.plan.round))].sort((a, b) => a - b)
  const third = pick.find((m) => m.plan.stage === 'third')
  for (const r of rounds) {
    const inRound = ko.filter((m) => m.plan.round === r).length
    if (third && inRound === 1) out.push(section('third', 'Spiel um Platz 3', [third], tv))
    out.push(
      section(
        `ko${r}`,
        koRoundName(inRound),
        pick.filter((m) => m.plan.stage === 'ko' && m.plan.round === r),
        tv,
      ),
    )
  }
  return out
}

const KO_SHORT: Record<string, string> = { Finale: 'F', Halbfinale: 'HF', Viertelfinale: 'VF', Achtelfinale: 'AF' }

/** Kurzes Kennzeichen eines Spiels: Gruppenbuchstabe, „HF1“, „F“, „P3“ … */
export function matchTag(tv: TournamentView, m: ResolvedMatch): string {
  const p = m.plan
  if (p.stage === 'group') {
    const g = tv.t.groups.find((x) => x.id === p.groupId)
    return g ? g.name.replace(/^Gruppe\s+/, '') : ''
  }
  if (p.stage === 'league') return String(p.index + 1)
  if (p.stage === 'third') return 'P3'
  const inRound = tv.matches.filter((x) => x.plan.stage === 'ko' && x.plan.round === p.round).length
  const name = koRoundName(inRound)
  const short = KO_SHORT[name] ?? `R${p.round + 1}`
  return inRound === 1 ? short : `${short}${p.index + 1}`
}

/** Name eines Teilnehmers – oder woher er noch kommt („1. Gruppe A“, „Sieger Halbfinale 1“). */
export function slotName(tv: TournamentView, id: ID | null | undefined, src: Source): string {
  if (id) return tv.t.participants.find((p) => p.id === id)?.name ?? '?'
  if (id === null) return 'Freilos'
  if (src.kind === 'winner') return `Sieger ${tv.byId[src.matchId]?.plan.label ?? ''}`.trim()
  if (src.kind === 'loser') return `Verlierer ${tv.byId[src.matchId]?.plan.label ?? ''}`.trim()
  if (src.kind === 'group') {
    const g = tv.t.groups.find((x) => x.id === src.groupId)
    return `${src.rank}. ${g?.name ?? 'Gruppe'}`
  }
  if (src.kind === 'best') return bestSlotName(src.rank, src.nth)
  return 'offen'
}

/** Ergebnis eines Spiels (Sätze, sonst Legs) – leer, solange es nicht begonnen hat. */
export function matchResult(m: ResolvedMatch): [number, number] | null {
  const v = m.view
  if (!v || !v.started) return null
  return v.withSets ? v.setsWon : v.legsWonTotal
}

/** Wer aus den Gruppen weiterkommt: die ersten perGroup jeder Gruppe und extra Beste dahinter (Liga: 0) */
export function koRule(tv: TournamentView): { perGroup: number; extra: number } {
  if (tv.t.settings.format !== 'groups') return { perGroup: 0, extra: 0 }
  return koQualify(tv.t.settings, tv.t.groups.map((g) => g.participantIds.length))
}

/** Wie viele aus jeder Gruppe sicher weiterkommen (0 = Liga ohne K.O.-Runde) */
export function qualifiers(tv: TournamentView): number {
  return koRule(tv).perGroup
}

/** „die ersten 2 jeder Gruppe und die 2 besten Dritten“ */
export function qualifyText(tv: TournamentView): string {
  const { perGroup, extra } = koRule(tv)
  return qualifyRule(perGroup, extra, tv.t.groups.length)
}

/**
 * Markiert in einer Gruppentabelle die Plätze, die gerade weiterkämen –
 * mit den im Moment besten Dritten (sobald sie gespielt haben).
 */
export function qualifyMark(tv: TournamentView): (index: number, participantId: ID) => boolean {
  const { perGroup, extra } = koRule(tv)
  const best = extra
    ? new Set(
        bestOfRank(tv.t, tv.standings, perGroup + 1)
          .slice(0, extra)
          .filter((r) => r.played > 0)
          .map((r) => r.participantId),
      )
    : null
  return (i, pid) => i < perGroup || (!!best && i === perGroup && best.has(pid))
}

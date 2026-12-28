import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ResolvedMatch, TournamentView } from '../../domain/tournament'
import type { ID } from '../../domain/types'
import { sideInfo } from '../../lib/overview'
import { matchResult, matchTag, slotName } from '../../lib/schedule'
import { BoardCard, Photo } from '../../ui/BoardCard'
import { GroupTable } from '../../ui/GroupTable'
import { Icon } from '../../ui/Icon'

/**
 * Was nach den laufenden Spielen auf den Boards drankommt: je Board das
 * dringendste wartende Spiel, ohne Teilnehmer, die gerade woanders spielen.
 */
function upNext(tv: TournamentView): Record<number, ResolvedMatch> {
  const busy = new Set<ID>()
  for (const s of tv.boards.slots) for (const m of [s.live, s.next]) for (const id of [m?.a, m?.b]) if (id) busy.add(id)
  const out: Record<number, ResolvedMatch> = {}
  const taken = new Set<ID>()
  for (const s of tv.boards.slots) {
    if (!s.live) continue
    const m = tv.boards.queue.find((q) => !taken.has(q.plan.id) && !(q.a && busy.has(q.a)) && !(q.b && busy.has(q.b)))
    if (!m) continue
    taken.add(m.plan.id)
    out[s.board] = m
  }
  return out
}

const pairName = (tv: TournamentView, m: ResolvedMatch) => `${slotName(tv, m.a, m.plan.a)} – ${slotName(tv, m.b, m.plan.b)}`

function SectionTitle({ title, gold = false, right }: { title: string; gold?: boolean; right?: ReactNode }) {
  return (
    <div className="stitle">
      <h2 className={gold ? 'is-gold' : undefined}>{title}</h2>
      {right}
    </div>
  )
}

function MoreLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="morelink">
      {children}
      <Icon name="chev" size={15} strokeWidth={2.5} />
    </Link>
  )
}

/** Kompakte Zeile für die K.O.-Runde in der Übersicht */
function KoLine({ tv, m }: { tv: TournamentView; m: ResolvedMatch }) {
  const res = matchResult(m)
  const board = tv.boards.boardOf[m.plan.id]
  return (
    <li className={`koline koline-${m.status}`}>
      <span className="mtag">{matchTag(tv, m)}</span>
      <span className={`ellipsis${m.status === 'done' && m.winner === m.a ? ' is-win' : ''}`}>{slotName(tv, m.a, m.plan.a)}</span>
      <span className="koline-score">
        {m.status === 'live' ? 'live' : m.status === 'done' && res ? `${res[0]}:${res[1]}` : m.status === 'bye' ? '–' : board ? `B${board}` : 'vs'}
      </span>
      <span className={`ellipsis${m.status === 'done' && m.winner === m.b ? ' is-win' : ''}`}>{slotName(tv, m.b, m.plan.b)}</span>
    </li>
  )
}

function Champion({ tv }: { tv: TournamentView }) {
  const champ = sideInfo(tv.t, tv.champion)
  const others = tv.placements.filter((p) => p.rank > 1)
  return (
    <section className="champion" aria-label="Turniersieger">
      <div className="champion-main">
        <span className="champion-label">
          <Icon name="trophy" size={22} />
          Turniersieger
        </span>
        <div className="champion-photos">
          {(champ.players.length ? champ.players : [champ.name]).map((p, i) => (
            <Photo key={i} name={p} active />
          ))}
        </div>
        <strong className="champion-name">{champ.name}</strong>
      </div>
      {others.length > 0 && (
        <ol className="placements">
          {others.map((p) => (
            <li key={p.participantId}>
              <span className="place">{p.rank}.</span>
              <span className="ellipsis">{sideInfo(tv.t, p.participantId).name}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function OverviewTab({ tv, canEdit }: { tv: TournamentView; canEdit: boolean }) {
  const base = `/turnier/${tv.t.id}`
  const after = upNext(tv)
  const busyBoards = tv.boards.slots.filter((s) => s.live).length
  const format = tv.t.settings.format
  const ko = tv.matches.filter((m) => m.plan.stage === 'ko' || m.plan.stage === 'third')
  const koStarted = ko.some((m) => m.status !== 'waiting' && m.status !== 'bye')
  // aktuelle K.O.-Runde: die erste mit offenen Spielen
  const openKo = ko.filter((m) => m.status !== 'done' && m.status !== 'bye')
  const koRound = openKo.length ? Math.min(...openKo.map((m) => m.plan.round)) : null
  const koShown = ko.filter((m) => koRound === null || m.plan.round === koRound || (m.plan.stage === 'third' && m.plan.round - 1 === koRound))

  return (
    <div className="ov">
      <div className="ov-left">
        {tv.finished ? (
          <Champion tv={tv} />
        ) : (
          <>
            <SectionTitle
              title="Auf den Boards"
              gold
              right={
                <span className="stitle-note">
                  {busyBoards} von {tv.boards.count} belegt
                </span>
              }
            />
            {tv.boards.slots.map((slot) => (
              <BoardCard key={slot.board} tv={tv} slot={slot} after={after[slot.board] && pairName(tv, after[slot.board])} canEdit={canEdit} />
            ))}
          </>
        )}
      </div>

      <div className="ov-right">
        {(format === 'ko' || koStarted) && (
          <section className="ov-block" aria-label="K.O.-Runde">
            <SectionTitle title={koRound === null ? 'K.O.-Runde' : (koShown[0]?.plan.label.replace(/\s+\d+$/, '') ?? 'K.O.-Runde')} right={<MoreLink to={`${base}/ko`}>Turnierbaum</MoreLink>} />
            <ul className="kolist">
              {koShown.map((m) => (
                <KoLine key={m.plan.id} tv={tv} m={m} />
              ))}
            </ul>
          </section>
        )}
        {format !== 'ko' && (
          <section className="ov-block" aria-label={format === 'league' ? 'Tabelle' : 'Gruppen'}>
            <SectionTitle title={format === 'league' ? 'Tabelle' : 'Gruppen'} right={<MoreLink to={`${base}/gruppen`}>{format === 'league' ? 'Ganze Tabelle' : 'Alle Tabellen'}</MoreLink>} />
            {tv.t.groups.map((g) => (
              <GroupTable key={g.id} tv={tv} groupId={g.id} title={format !== 'league'} />
            ))}
          </section>
        )}
      </div>
    </div>
  )
}

import { Link } from 'react-router-dom'
import type { ResolvedMatch, TournamentView } from '../domain/tournament'
import type { ID } from '../domain/types'
import { liveMatch } from '../lib/overview'
import { matchResult, matchTag, slotName } from '../lib/schedule'
import { Avatars, StatusPill } from './components'
import { Icon } from './Icon'

function playersOf(tv: TournamentView, id: ID | null | undefined): string[] {
  if (!id) return []
  const part = tv.t.participants.find((p) => p.id === id)
  const names = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
  return (part?.playerIds ?? []).map((pid) => names[pid] ?? '')
}

function Score({ tv, m }: { tv: TournamentView; m: ResolvedMatch }) {
  if (m.status === 'live') {
    const info = liveMatch(tv, m)
    return (
      <span className="score-live" aria-label={`Rest ${info.rest[0]} zu ${info.rest[1]}, Legs ${info.legs[0]} zu ${info.legs[1]}`}>
        <span className={info.turn === 0 ? 'sl-rest is-on' : 'sl-rest'}>{info.rest[0]}</span>
        <span className="sl-legs">{info.legs[0]}</span>
        <span className="sl-legs">{info.legs[1]}</span>
        <span className={info.turn === 1 ? 'sl-rest is-on' : 'sl-rest'}>{info.rest[1]}</span>
      </span>
    )
  }
  const res = matchResult(m)
  if (m.status === 'done' && res) {
    return (
      <span className="score-done" aria-label={`${res[0]} zu ${res[1]}`}>
        <span className={res[0] > res[1] ? 'is-win' : undefined}>{res[0]}</span>
        <span className="sep">:</span>
        <span className={res[1] > res[0] ? 'is-win' : undefined}>{res[1]}</span>
      </span>
    )
  }
  return <span className="score-vs">VS</span>
}

/** Eine Zeile im Spielplan */
export function MatchRow({ tv, m, canEdit }: { tv: TournamentView; m: ResolvedMatch; canEdit: boolean }) {
  const board = tv.boards.boardOf[m.plan.id]
  const names = [slotName(tv, m.a, m.plan.a), slotName(tv, m.b, m.plan.b)]
  const known = [!!m.a, !!m.b]
  const win = m.status === 'done' ? [m.winner === m.a, m.winner === m.b] : [false, false]
  const href = `/turnier/${tv.t.id}/spiel/${m.plan.id}`

  let status
  let action = null
  if (m.status === 'done') {
    status = (
      <span className="mstatus">
        <Icon name="check" size={16} strokeWidth={2.5} />
        Beendet{m.state?.board ? ` · Board ${m.state.board}` : ''}
      </span>
    )
  } else if (m.status === 'live') {
    status = (
      <span className="mstatus is-live">
        <StatusPill status="live" />
        {board && <span className="mboard">Board {board}</span>}
      </span>
    )
    if (canEdit)
      action = (
        <Link to={href} className="btn btn-primary btn-mini">
          <Icon name="pen" size={15} strokeWidth={2.4} />
          Eingabe
        </Link>
      )
  } else if (m.status === 'ready') {
    status = board ? (
      <span className="mstatus is-next">
        Als Nächstes · <span className="mboard">Board {board}</span>
      </span>
    ) : (
      <span className="mstatus">Bereit</span>
    )
    if (canEdit && board)
      action = (
        <Link to={href} className="btn btn-outline btn-mini">
          <Icon name="play" size={14} strokeWidth={2.4} />
          Starten
        </Link>
      )
  } else if (m.status === 'bye' || m.a === null || m.b === null) {
    status = <span className="mstatus">Freilos · kommt direkt weiter</span>
  } else {
    status = <span className="mstatus">Wartet</span>
  }

  return (
    <li className={`mrow mrow-${m.status}`}>
      <span className="mtag" title={m.plan.label}>
        {matchTag(tv, m)}
      </span>
      <span className={`mteam mteam-a${known[0] ? '' : ' is-open'}${win[0] ? ' is-win' : ''}`}>
        <span className="ellipsis">{names[0]}</span>
        {known[0] && <Avatars players={playersOf(tv, m.a)} size={24} />}
      </span>
      <span className="mscore">
        <Score tv={tv} m={m} />
      </span>
      <span className={`mteam mteam-b${known[1] ? '' : ' is-open'}${win[1] ? ' is-win' : ''}`}>
        {known[1] && <Avatars players={playersOf(tv, m.b)} size={24} />}
        <span className="ellipsis">{names[1]}</span>
      </span>
      <span className="mstat">{status}</span>
      <span className="maction">{action}</span>
    </li>
  )
}

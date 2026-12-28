import type { Dart } from '../../domain/darts'
import { scoreDarts, type MatchView } from '../../domain/match'
import type { TournamentView } from '../../domain/tournament'
import type { ID, Participant, Side } from '../../domain/types'
import { fmt1 } from '../../lib/format'
import { finishLabels, legDarts, sideAverage } from '../../lib/matchInput'
import { Photo } from '../../ui/BoardCard'
import { Icon } from '../../ui/Icon'

/** Spielstand oben: zwei schräg geteilte Hälften wie in der Live-Übersicht */
export function Scoreboard({
  tv,
  view,
  parts,
  names,
  pending,
}: {
  tv: TournamentView
  view: MatchView
  parts: [Participant, Participant]
  names: Record<ID, string>
  pending: Dart[]
}) {
  return (
    <section className="msb" aria-label="Spielstand">
      {([0, 1] as Side[]).map((side) => (
        <Half key={side} tv={tv} view={view} side={side} part={parts[side]} names={names} pending={view.turn === side ? pending : []} />
      ))}
    </section>
  )
}

function Half({
  tv,
  view,
  side,
  part,
  names,
  pending,
}: {
  tv: TournamentView
  view: MatchView
  side: Side
  part: Participant
  names: Record<ID, string>
  pending: Dart[]
}) {
  const s = tv.t.settings.match
  const on = view.turn === side
  const team = part.playerIds.length > 1
  // Bei Einzeldarts den Rest schon während der Aufnahme mitzählen
  const rest = pending.length ? scoreDarts(view.remaining[side], pending, view.opened[side], s.inMode, s.outMode).rem : view.remaining[side]
  const finish = finishLabels(rest, s.outMode, view.opened[side], 3 - pending.length)
  const legs = view.withSets ? view.legsWonInSet[side] : view.legsWonTotal[side]
  const thrower = on ? view.currentPlayer : null
  const darts = legDarts(view, side) + pending.length

  return (
    <div role="group" className={`mhalf mhalf-${side}${on ? ' is-on' : ''}`} aria-label={`${part.name}: Rest ${rest}, ${legs} ${legs === 1 ? 'Leg' : 'Legs'}${on ? ', am Wurf' : ''}`}>
      <div className="mhalf-top">
        <div className="mhalf-who">
          <span className="mhalf-name">{part.name}</span>
          {on && (
            <span className="mturn">
              <Icon name="target" size={14} strokeWidth={2.5} />
              {team && thrower ? `Am Wurf: ${names[thrower] ?? ''}` : 'Am Wurf'}
            </span>
          )}
        </div>
        <div className="mhalf-photos">
          {part.playerIds.map((pid) => (
            <Photo key={pid} name={names[pid] ?? '?'} active={thrower === pid} />
          ))}
        </div>
      </div>
      <div className="mhalf-score">
        {view.withSets && (
          <span className="msets" aria-hidden="true">
            <small>Sätze</small>
            {view.setsWon[side]}
          </span>
        )}
        <span className="mlegs" aria-hidden="true">
          {view.withSets && <small>Legs</small>}
          {legs}
        </span>
        <span className="mrest" aria-hidden="true">
          {rest}
        </span>
      </div>
      <div className="mhalf-info">
        <span className="mroute" aria-label={finish ? `Checkout: ${finish.join(', ')}` : undefined}>
          {finish?.map((d, i) => (
            <span key={i} className="mchip">
              {d}
            </span>
          ))}
        </span>
        <span className="mavg">
          Ø <strong>{fmt1(sideAverage(view, side))}</strong> · {darts} Darts
        </span>
      </div>
    </div>
  )
}

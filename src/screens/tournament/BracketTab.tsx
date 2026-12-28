import { koRoundName, type ResolvedMatch, type TournamentView } from '../../domain/tournament'
import type { ID } from '../../domain/types'
import { liveMatch, sideInfo } from '../../lib/overview'
import { matchResult, matchTag, slotName } from '../../lib/schedule'
import { Photo } from '../../ui/BoardCard'
import { Avatars, StatusPill } from '../../ui/components'
import { Icon } from '../../ui/Icon'

/** Höhe einer Spielkarte samt Abstand – bestimmt, wie hoch der Baum wird */
const SLOT = 116

function names(tv: TournamentView, id: ID | null | undefined): string[] {
  return id ? sideInfo(tv.t, id).players : []
}

function KoCard({ tv, m }: { tv: TournamentView; m: ResolvedMatch }) {
  const res = matchResult(m)
  const live = m.status === 'live' ? liveMatch(tv, m) : null
  const board = tv.boards.boardOf[m.plan.id]
  const sides = [
    { id: m.a, src: m.plan.a },
    { id: m.b, src: m.plan.b },
  ]
  let status
  if (m.status === 'live') status = <StatusPill status="live" />
  else if (m.status === 'done') status = <span className="kc-note">Beendet</span>
  else if (m.status === 'bye') status = <span className="kc-note">Freilos</span>
  else if (m.status === 'ready' && board) status = <span className="kc-note is-next">Als Nächstes · Board {board}</span>
  else status = <span className="kc-note">{m.status === 'ready' ? 'Bereit' : 'Wartet'}</span>

  return (
    <article className={`kc kc-${m.status}`} aria-label={m.plan.label}>
      <div className="kc-head">
        <span className="mtag">{matchTag(tv, m)}</span>
        {status}
      </div>
      {sides.map((s, i) => {
        const win = m.status === 'done' && m.winner === s.id && !!s.id
        const score = live ? live.legs[i] : res ? res[i] : ''
        return (
          <div key={i} className={`kc-side${win ? ' is-win' : ''}${s.id ? '' : ' is-open'}${live?.turn === i ? ' is-on' : ''}`}>
            {s.id && <Avatars players={names(tv, s.id)} size={20} />}
            <span className="ellipsis">{slotName(tv, s.id, s.src)}</span>
            <span className="kc-score">{score}</span>
          </div>
        )
      })}
    </article>
  )
}

export function BracketTab({ tv }: { tv: TournamentView }) {
  const ko = tv.matches.filter((m) => m.plan.stage === 'ko')
  const third = tv.matches.find((m) => m.plan.stage === 'third')
  if (!ko.length) return <p className="tab-note">Dieses Turnier hat keine K.O.-Runde.</p>

  const rounds = Math.max(...ko.map((m) => m.plan.round)) + 1
  const byRound = Array.from({ length: rounds }, (_, r) => ko.filter((m) => m.plan.round === r).sort((a, b) => a.plan.index - b.plan.index))
  const height = (byRound[0]?.length ?? 1) * SLOT
  const final = byRound[rounds - 1]?.[0]
  const champ = final?.winner ? sideInfo(tv.t, final.winner) : null
  const open = ko.filter((m) => m.status !== 'done' && m.status !== 'bye')
  const current = open.length ? Math.min(...open.map((m) => m.plan.round)) : null

  return (
    <div className="bracket-wrap">
      <div className="sched-head">
        <h2 className="tab-title">K.O.-Runde</h2>
        {tv.t.settings.format === 'groups' && !tv.matches.some((m) => m.plan.stage === 'ko' && m.status !== 'waiting' && m.status !== 'bye') && (
          <p className="tab-note">Die Paarungen stehen fest, sobald die Gruppen fertig sind.</p>
        )}
      </div>
      <div className="bracket-scroll">
        <div className="bracket">
          {byRound.map((ms, r) => (
            <div key={r} className="bk-col">
              <h3 className={r === current ? 'bk-title is-current' : 'bk-title'}>{koRoundName(ms.length)}</h3>
              <div className="bk-matches" style={{ height }}>
                {ms.map((m) => (
                  <div key={m.plan.id} className="bk-slot">
                    <KoCard tv={tv} m={m} />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className="bk-col bk-col-champ">
            <h3 className="bk-title">Turniersieger</h3>
            <div className="bk-matches" style={{ height }}>
              <div className={champ ? 'bk-champ has' : 'bk-champ'}>
                <Icon name="trophy" size={26} />
                {champ ? (
                  <>
                    <div className="bk-champ-photos">
                      {(champ.players.length ? champ.players : [champ.name]).map((p, i) => (
                        <Photo key={i} name={p} active />
                      ))}
                    </div>
                    <strong>{champ.name}</strong>
                  </>
                ) : (
                  <span>steht noch aus</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {third && (
        <section className="bk-third" aria-label="Spiel um Platz 3">
          <h3 className="bk-title">Spiel um Platz 3</h3>
          <KoCard tv={tv} m={third} />
        </section>
      )}
    </div>
  )
}

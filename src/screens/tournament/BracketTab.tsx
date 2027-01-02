import { useState } from 'react'
import { koRoundKey, koRoundName, type ResolvedMatch, type TournamentView } from '../../domain/tournament'
import type { ID } from '../../domain/types'
import { liveMatch, sideInfo } from '../../lib/overview'
import { matchResult, matchTag, slotName } from '../../lib/schedule'
import { useStore } from '../../store/StoreContext'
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

const errText = (e: unknown) => {
  const msg = e instanceof Error ? e.message : String(e)
  return /permission/i.test(msg) ? 'Keine Berechtigung – bist du als Veranstalter angemeldet?' : `Das hat nicht geklappt: ${msg}`
}

/**
 * Spiellänge einer K.-o.-Runde unter ihrem Titel. Veranstalter können sie mit − / + ändern,
 * solange in der Runde noch kein Spiel begonnen hat (sonst würden laufende Spiele anders gewertet).
 */
function RoundLength({
  tv,
  roundKey,
  name,
  matches,
  canEdit,
  onSave,
}: {
  tv: TournamentView
  roundKey: string
  name: string
  matches: ResolvedMatch[]
  canEdit: boolean
  onSave: (key: string, n: number) => void
}) {
  const s = tv.t.settings
  const withSets = s.match.bestOfSets > 1
  const value = s.koBestOf?.[roundKey] ?? (withSets ? s.match.bestOfSets : s.match.bestOfLegs)
  const label = withSets ? `Best of ${value} Sätze` : `Best of ${value}`
  const started = matches.some((m) => m.status === 'live' || m.status === 'done')
  if (!canEdit || started) {
    return (
      <span className="bk-len" title={canEdit ? 'Die Runde hat schon begonnen – die Länge bleibt.' : undefined}>
        {label}
      </span>
    )
  }
  const max = withSets ? 7 : 21
  return (
    <span className="bk-len is-edit" role="group" aria-label={`Länge ${name}`}>
      <button type="button" className="bk-len-btn" aria-label={`${name} kürzer`} disabled={value <= 1} onClick={() => onSave(roundKey, value - 2)}>
        <Icon name="minus" size={14} />
      </button>
      <span className="bk-len-value" aria-live="polite">
        {label}
      </span>
      <button type="button" className="bk-len-btn" aria-label={`${name} länger`} disabled={value + 2 > max} onClick={() => onSave(roundKey, value + 2)}>
        <Icon name="plus" size={14} />
      </button>
    </span>
  )
}

export function BracketTab({ tv, canEdit }: { tv: TournamentView; canEdit: boolean }) {
  const store = useStore()
  const [error, setError] = useState('')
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

  const saveLength = async (key: string, n: number) => {
    const s = tv.t.settings
    const base = s.match.bestOfSets > 1 ? s.match.bestOfSets : s.match.bestOfLegs
    const koBestOf = { ...s.koBestOf }
    if (n === base) delete koBestOf[key]
    else koBestOf[key] = n
    setError('')
    try {
      await store.saveTournament({ ...tv.t, settings: { ...s, koBestOf }, updatedAt: Date.now() })
    } catch (e) {
      setError(errText(e))
    }
  }

  return (
    <div className="bracket-wrap">
      <div className="sched-head">
        <h2 className="tab-title">K.O.-Runde</h2>
        {tv.t.settings.format === 'groups' && !tv.matches.some((m) => m.plan.stage === 'ko' && m.status !== 'waiting' && m.status !== 'bye') && (
          <p className="tab-note">Die Paarungen stehen fest, sobald die Gruppen fertig sind.</p>
        )}
        {error && <p className="tab-note error">{error}</p>}
      </div>
      <div className="bracket-scroll">
        <div className="bracket">
          {byRound.map((ms, r) => (
            <div key={r} className="bk-col">
              <div className="bk-head">
                <h3 className={r === current ? 'bk-title is-current' : 'bk-title'}>{koRoundName(ms.length)}</h3>
                <RoundLength tv={tv} roundKey={koRoundKey(ms.length)} name={koRoundName(ms.length)} matches={ms} canEdit={canEdit} onSave={saveLength} />
              </div>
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
            <div className="bk-head">
              <h3 className="bk-title">Turniersieger</h3>
              <span className="bk-len" aria-hidden="true" />
            </div>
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
          <div className="bk-head">
            <h3 className="bk-title">Spiel um Platz 3</h3>
            <RoundLength tv={tv} roundKey={koRoundKey('third')} name="Spiel um Platz 3" matches={[third]} canEdit={canEdit} onSave={saveLength} />
          </div>
          <KoCard tv={tv} m={third} />
        </section>
      )}
    </div>
  )
}

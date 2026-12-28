import { Link } from 'react-router-dom'
import type { BoardSlot } from '../domain/boards'
import type { TournamentView } from '../domain/tournament'
import type { Side } from '../domain/types'
import { liveMatch, sideInfo, type SideInfo } from '../lib/overview'
import { Icon } from './Icon'
import { usePhotoOf } from './photoContext'
import { PhotoImg } from './photos'

/** Spielerfoto im Paarungs-Look – ohne Foto ein Platzhalter (Kopf und Schultern im Rahmen). */
export function Photo({ name, active = false }: { name: string; active?: boolean }) {
  const src = usePhotoOf()(name)
  return (
    <span className={active ? 'photo is-active' : 'photo'}>
      <span className={src ? 'photo-frame has-photo' : 'photo-frame'}>
        {src ? (
          <PhotoImg src={src} />
        ) : (
          <svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
            <circle cx="50" cy="44" r="21" />
            <path d="M10 120 C10 88 28 72 50 72 C72 72 90 88 90 120 Z" />
          </svg>
        )}
      </span>
      <span className="photo-name">{name}</span>
    </span>
  )
}

function Half({ info, side, on, thrower, legs, rest }: { info: SideInfo; side: Side; on: boolean; thrower: number | null; legs?: number; rest?: number }) {
  const hasScore = legs !== undefined && rest !== undefined
  return (
    <div className={`half half-${side}${on ? ' is-on' : ''}`}>
      <div className="half-photos">
        {info.players.length ? info.players.map((p, i) => <Photo key={i} name={p} active={on && thrower === i} />) : <Photo name={info.name} />}
      </div>
      {hasScore ? (
        <div className="half-score">
          <span className="half-legs" aria-label={`${legs} Legs`}>
            {legs}
          </span>
          <span className="half-rest" aria-label={`Rest ${rest}`}>
            {rest}
          </span>
        </div>
      ) : (
        <div className="half-team">{info.name}</div>
      )}
    </div>
  )
}

function bestOf(tv: TournamentView) {
  const m = tv.t.settings.match
  return m.bestOfSets > 1 ? `Best of ${m.bestOfSets} Sätze` : `Best of ${m.bestOfLegs}`
}

/** Ein Board in der Turnierübersicht: laufendes Spiel, nächstes Spiel oder frei. */
export function BoardCard({ tv, slot, after, canEdit }: { tv: TournamentView; slot: BoardSlot; after?: string; canEdit: boolean }) {
  const m = slot.live ?? slot.next
  const base = `/turnier/${tv.t.id}`

  if (!m) {
    return (
      <section className="board is-free" aria-label={`Board ${slot.board}`}>
        <div className="board-head">
          <span className="board-title">
            Board {slot.board} <span>· frei</span>
          </span>
        </div>
        <p className="board-empty">Gerade ist kein Spiel bereit – die nächsten Spiele warten noch auf ihre Teilnehmer.</p>
      </section>
    )
  }

  const info = liveMatch(tv, m)
  const live = !!slot.live
  const sides: [SideInfo, SideInfo] = live ? info.sides : [sideInfo(tv.t, m.a), sideInfo(tv.t, m.b)]
  return (
    <section className={live ? 'board is-live' : 'board'} aria-label={`Board ${slot.board}`}>
      <div className="board-head">
        <span className="board-title">
          Board {slot.board} <span>· {live ? info.label : 'Als Nächstes'}</span>
        </span>
        <span className="board-meta">
          {live ? `${bestOf(tv)} · ${info.leg}` : info.label}
        </span>
      </div>
      <div className={live ? 'board-pair' : 'board-pair is-next'}>
        {([0, 1] as const).map((s) => (
          <Half
            key={s}
            info={sides[s]}
            side={s}
            on={live && info.turn === s}
            thrower={info.thrower}
            legs={live ? info.legs[s] : undefined}
            rest={live ? info.rest[s] : undefined}
          />
        ))}
        {!live && (
          <span className="board-vs" aria-hidden="true">
            VS
          </span>
        )}
      </div>
      <div className="board-foot">
        <span className="board-after">
          {live ? (
            after ? (
              <>
                Danach: <strong>{after}</strong>
              </>
            ) : (
              'Danach: noch offen'
            )
          ) : (
            'Wartet auf den Start'
          )}
        </span>
        {canEdit && (
          <Link to={`${base}/spiel/${m.plan.id}`} className="btn btn-primary btn-mini">
            <Icon name={live ? 'pen' : 'play'} size={15} strokeWidth={2.4} />
            {live ? 'Eingabe' : 'Starten'}
          </Link>
        )}
      </div>
    </section>
  )
}

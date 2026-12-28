import { participantMap, type TournamentView } from '../domain/tournament'
import type { ID } from '../domain/types'
import { fmt2 } from '../lib/format'
import { qualifyMark } from '../lib/schedule'
import { Avatars } from './components'

/** Hinweis neben dem Gruppennamen: live auf Board, als Nächstes oder abgeschlossen */
function groupNote(tv: TournamentView, groupId: ID): { text: string; live: boolean } | null {
  const ms = tv.matches.filter((m) => m.plan.groupId === groupId)
  const live = ms.filter((m) => m.status === 'live')
  if (live.length) {
    const boards = live.map((m) => tv.boards.boardOf[m.plan.id]).filter(Boolean)
    return { text: boards.length ? `live auf Board ${boards.join(' und ')}` : 'live', live: true }
  }
  const next = ms.find((m) => m.status === 'ready' && tv.boards.boardOf[m.plan.id])
  if (next) return { text: `Als Nächstes auf Board ${tv.boards.boardOf[next.plan.id]}`, live: false }
  if (tv.groupComplete[groupId]) return { text: 'abgeschlossen', live: false }
  return null
}

export function GroupTable({ tv, groupId, full = false, title = true }: { tv: TournamentView; groupId: ID; full?: boolean; title?: boolean }) {
  const group = tv.t.groups.find((g) => g.id === groupId)
  const rows = tv.standings[groupId] ?? []
  const parts = participantMap(tv.t)
  const names = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
  const inLive = new Set(tv.matches.filter((m) => m.status === 'live').flatMap((m) => [m.a, m.b]))
  const isQ = qualifyMark(tv)
  const note = groupNote(tv, groupId)
  const name = group?.name ?? 'Tabelle'

  return (
    <section className="gtable" aria-label={name}>
      {title && (
        <div className="gtable-head">
          <h3 className="tag-gold">{name}</h3>
          {note && <span className={note.live ? 'gnote is-live' : 'gnote'}>{note.text}</span>}
        </div>
      )}
      <table className="table">
        <thead>
          <tr>
            <th scope="col" className="c-rank">
              Pl.
            </th>
            <th scope="col" className="c-name">
              {tv.t.mode === 'team' ? 'Team' : 'Spieler'}
            </th>
            <th scope="col">Sp.</th>
            {full && (
              <>
                <th scope="col">S</th>
                <th scope="col">N</th>
              </>
            )}
            <th scope="col">Legs</th>
            {full && (
              <>
                <th scope="col">+/−</th>
                <th scope="col">Ø</th>
              </>
            )}
            <th scope="col" className="c-num">
              Pkt.
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const p = parts[r.participantId]
            const diff = r.legsFor - r.legsAgainst
            return (
              <tr key={r.participantId} className={isQ(i, r.participantId) ? 'is-q' : undefined}>
                <td className="c-rank">{i + 1}</td>
                <th scope="row" className="c-name">
                  <span className="cell-team">
                    <Avatars players={(p?.playerIds ?? []).map((id) => names[id] ?? '')} size={20} />
                    <span className="ellipsis">{p?.name ?? '?'}</span>
                    {inLive.has(r.participantId) && <span className="chip-live">Live</span>}
                  </span>
                </th>
                <td>{r.played}</td>
                {full && (
                  <>
                    <td>{r.won}</td>
                    <td>{r.lost}</td>
                  </>
                )}
                <td>
                  {r.legsFor}:{r.legsAgainst}
                </td>
                {full && (
                  <>
                    <td>{diff > 0 ? `+${diff}` : diff}</td>
                    <td>{r.avg ? fmt2(r.avg) : '–'}</td>
                  </>
                )}
                <td className="c-num">
                  <strong>{r.points}</strong>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

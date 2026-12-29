import { Link, useNavigate } from 'react-router-dom'
import type { MatchView } from '../../domain/match'
import { canReopen, participantMap, type ResolvedMatch, type TournamentView } from '../../domain/tournament'
import type { ID, Participant, Side } from '../../domain/types'
import { fmt1, pct } from '../../lib/format'
import { legStories, matchTitle, sideStats, winnerGoesTo } from '../../lib/matchInput'
import { qualifyMark } from '../../lib/schedule'
import { Photo } from '../../ui/BoardCard'
import { Icon } from '../../ui/Icon'

/** Ergebnis, Statistik und was als Nächstes auf dem Board gespielt wird */
export function EndScreen({
  tv,
  m,
  view,
  parts,
  names,
  board,
  canEdit,
  onReopen,
}: {
  tv: TournamentView
  m: ResolvedMatch
  view: MatchView
  parts: [Participant, Participant]
  names: Record<ID, string>
  board: number
  canEdit: boolean
  onReopen: () => void
}) {
  const navigate = useNavigate()
  const w = (view.winner ?? 0) as Side
  const score = view.withSets ? view.setsWon : view.legsWonTotal
  const stories = legStories(view)
  const st = [sideStats(view, 0), sideStats(view, 1)] as const
  const reopenable = canReopen(tv, m.plan.id)
  const slot = tv.boards.slots[board - 1]
  const next = slot?.next && slot.next.plan.id !== m.plan.id ? slot.next : null
  /** Es gibt noch spielbare Spiele, nur sind deren Teams gerade auf einem anderen Board */
  const blocked = tv.matches.some((x) => x.plan.id !== m.plan.id && (x.status === 'ready' || x.status === 'live'))
  const goesTo = winnerGoesTo(tv, m.plan.id)
  const gid = m.plan.groupId
  const rows = gid ? (tv.standings[gid] ?? []) : []
  const pmap = participantMap(tv.t)
  const isQ = qualifyMark(tv)
  const plural = parts[w].playerIds.length > 1

  // [Bezeichnung, Wert links, Wert rechts, Zahl zum Vergleichen links/rechts]
  const lines: [string, string, string, number, number][] = [
    ['Ø', fmt1(st[0].avg), fmt1(st[1].avg), st[0].avg, st[1].avg],
    ['First 9', fmt1(st[0].first9), fmt1(st[1].first9), st[0].first9, st[1].first9],
    ['180er', String(st[0].t180 || '–'), String(st[1].t180 || '–'), st[0].t180, st[1].t180],
    ['100+', String(st[0].t100 || '–'), String(st[1].t100 || '–'), st[0].t100, st[1].t100],
    ['Höchstes Finish', String(st[0].highFinish || '–'), String(st[1].highFinish || '–'), st[0].highFinish, st[1].highFinish],
    ['Doppelquote', st[0].doubleRate === null ? '–' : pct(st[0].doubleRate), st[1].doubleRate === null ? '–' : pct(st[1].doubleRate), st[0].doubleRate ?? 0, st[1].doubleRate ?? 0],
  ]

  return (
    <div className="mend">
      <section className="mend-result" aria-labelledby="end-title">
        <div className="mend-top">
          <p className="meyebrow">
            <Icon name="trophy" size={20} />
            Spiel beendet
          </p>
          <span className="mend-meta">
            {matchTitle(tv.t, m)} · Endstand in {view.withSets ? 'Sätzen' : 'Legs'}
          </span>
        </div>
        <h2 id="end-title" className="sr-only">
          {parts[w].name} {plural ? 'gewinnen' : 'gewinnt'} {Math.max(...score)}:{Math.min(...score)}
        </h2>

        <div className="mend-score">
          {([0, 1] as Side[]).map((s) => (
            <div key={s} className={`mend-side mend-side-${s}${s === w ? ' is-win' : ''}`}>
              <span className="mend-photos is-on">
                {parts[s].playerIds.map((pid) => (
                  <Photo key={pid} name={names[pid] ?? '?'} active={s === w} />
                ))}
              </span>
              <span className="mend-name">{parts[s].name}</span>
            </div>
          ))}
          <div className="mend-boxes" aria-hidden="true">
            <span className={w === 0 ? 'is-win' : undefined}>{score[0]}</span>
            <span className={w === 1 ? 'is-win' : undefined}>{score[1]}</span>
          </div>
        </div>

        {stories.length > 0 && (
          <ol className="mend-legs" aria-label="Legs">
            {stories.map((x) => (
              <li key={x.index} className={x.winner === w ? 'is-win' : undefined}>
                <small>
                  {x.set ? `Satz ${x.set} · ` : ''}Leg {x.index + 1}
                </small>
                <strong>{parts[x.winner].name}</strong>
                <span>
                  {x.limit === 'bull'
                    ? `Darts-Limit nach ${x.darts} Darts · Ausbullen gewonnen`
                    : x.limit
                      ? `Darts-Limit · weniger Rest nach ${x.darts} Darts`
                      : `${names[x.player] ?? parts[x.winner].name} checkt ${x.finish} · ${x.darts} Darts`}
                </span>
              </li>
            ))}
          </ol>
        )}

        <table className="mend-stats">
          <caption className="sr-only">Statistik im Vergleich</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">{parts[0].name}</th>
              <th scope="col">Wert</th>
              <th scope="col">{parts[1].name}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([label, a, b, x, y]) => (
              <tr key={label}>
                <td className={x > y ? 'is-best' : undefined}>{a}</td>
                <th scope="row">{label}</th>
                <td className={y > x ? 'is-best' : undefined}>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {canEdit && (
          <div className="mend-foot">
            <button type="button" className="btn btn-outline btn-medium" disabled={!reopenable} onClick={onReopen}>
              <Icon name="undo" size={18} />
              Letzte Aufnahme korrigieren
            </button>
            {!reopenable && <span className="mend-foot-note">Geht nicht mehr – das Folgespiel hat schon begonnen.</span>}
          </div>
        )}
      </section>

      <aside className="mend-aside">
        {tv.finished ? (
          <section className="mend-next">
            <p className="meyebrow">Turnier beendet</p>
            <p className="mend-champ">
              <Icon name="trophy" size={22} />
              {pmap[tv.champion ?? '']?.name ?? 'Alle Spiele sind gespielt.'}
            </p>
            <Link to={`/turnier/${tv.t.id}`} className="btn btn-primary">
              Zur Siegerehrung
              <Icon name="chev" size={20} strokeWidth={2.4} />
            </Link>
          </section>
        ) : next ? (
          <NextMatch tv={tv} next={next} names={names} board={board} canEdit={canEdit} onGo={() => navigate(`/turnier/${tv.t.id}/spiel/${next.plan.id}`)} />
        ) : (
          <section className="mend-next is-empty">
            <p className="meyebrow">Als Nächstes</p>
            <p>
              Gerade ist {tv.boards.count > 1 ? `für Board ${board} ` : ''}kein Spiel frei –{' '}
              {blocked
                ? `die übrigen Spiele brauchen ${plural ? 'Teams' : 'Spieler'}, die gerade auf einem anderen Board dran sind.`
                : 'die nächsten Spiele warten noch auf Ergebnisse.'}
            </p>
          </section>
        )}

        {goesTo && !tv.finished && (
          <p className="mend-goes">
            <Icon name="bracket" size={18} />
            <span>
              Weiter für {parts[w].name}: <strong>{goesTo.plan.label}</strong>
            </span>
          </p>
        )}

        {gid && rows.length > 0 && (
          <section className="mend-table" aria-label="Tabelle nach diesem Spiel">
            <h3 className="msmall">{tv.t.groups.find((g) => g.id === gid)?.name ?? 'Tabelle'} nach diesem Spiel</h3>
            <ol>
              {rows.map((r, i) => (
                <li key={r.participantId} className={[isQ(i, r.participantId) ? 'is-q' : '', r.participantId === m.a || r.participantId === m.b ? 'is-here' : ''].join(' ').trim() || undefined}>
                  <span className="mend-rank">{i + 1}</span>
                  <span className="mend-team">{pmap[r.participantId]?.name ?? '?'}</span>
                  <span className="mend-legs-col">
                    {r.legsFor}:{r.legsAgainst}
                  </span>
                  <strong>{r.points}</strong>
                </li>
              ))}
            </ol>
          </section>
        )}

        <Link to={`/turnier/${tv.t.id}`} className="mend-back">
          <Icon name="back" size={16} strokeWidth={2.5} />
          Zurück zum Turnier
        </Link>
      </aside>
    </div>
  )
}

function NextMatch({
  tv,
  next,
  names,
  board,
  canEdit,
  onGo,
}: {
  tv: TournamentView
  next: ResolvedMatch
  names: Record<ID, string>
  board: number
  canEdit: boolean
  onGo: () => void
}) {
  const pmap = participantMap(tv.t)
  const a = next.a ? pmap[next.a] : undefined
  const b = next.b ? pmap[next.b] : undefined
  return (
    <section className="mend-next" aria-label="Als Nächstes">
      <p className="meyebrow">Als Nächstes{tv.boards.count > 1 ? ` auf Board ${board}` : ''}</p>
      <div className="mend-vs">
        <span className="mend-vs-photos is-on">{a?.playerIds.map((pid) => <Photo key={pid} name={names[pid] ?? '?'} />)}</span>
        <span className="mend-vs-mark" aria-hidden="true">
          VS
        </span>
        <span className="mend-vs-photos is-on">{b?.playerIds.map((pid) => <Photo key={pid} name={names[pid] ?? '?'} />)}</span>
      </div>
      <div className="mend-vs-names">
        <strong>{a?.name ?? '?'}</strong>
        <span>{matchTitle(tv.t, next)}</span>
        <strong>{b?.name ?? '?'}</strong>
      </div>
      {canEdit && (
        <button type="button" className="btn btn-primary" onClick={onGo}>
          Nächstes Spiel starten
          <Icon name="play" size={20} strokeWidth={2.4} />
        </button>
      )}
    </section>
  )
}

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { matchSummary, todayIso } from '../lib/format'
import { pickFeatured, summarize, untilLabel, type LiveMatch, type Overview } from '../lib/overview'
import { useAllTournamentViews, useAuth } from '../store/StoreContext'
import { Avatars, Progress, StatusPill } from '../ui/components'
import { Flash } from '../ui/Flash'
import { Icon } from '../ui/Icon'
import { InstallHint } from '../ui/InstallHint'
import { DeleteTournamentDialog } from './tournament/DeleteDialog'

const WEEKDAY = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const MONTH = ['JAN', 'FEB', 'MÄR', 'APR', 'MAI', 'JUN', 'JUL', 'AUG', 'SEP', 'OKT', 'NOV', 'DEZ']

function dateParts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return {
    day: String(d).padStart(2, '0'),
    month: `${MONTH[m - 1] ?? ''} ${y}`,
    long: `${WEEKDAY[wd] ?? ''}, ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`,
  }
}

export function TournamentsPage() {
  const views = useAllTournamentViews()
  const { canEdit } = useAuth()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState<string | null>(null)

  if (!views) return <div className="page-loading">Lade Turniere …</div>

  const today = todayIso()
  const list = views.map((tv) => summarize(tv, today))
  const settingsById = Object.fromEntries(views.map((tv) => [tv.t.id, tv.t.settings]))
  const doomed = deleting ? views.find((tv) => tv.t.id === deleting) : undefined
  const onDelete = canEdit ? (id: string) => setDeleting(id) : undefined
  const featured = pickFeatured(list)
  const rest = list.filter((o) => o !== featured)
  const liveCount = list.filter((o) => o.status === 'live').length
  const plannedCount = list.filter((o) => o.status === 'planned').length
  const newHref = canEdit ? '/neu' : '/anmelden?weiter=/neu'

  const sub = [
    `${list.length} ${list.length === 1 ? 'Turnier' : 'Turniere'}`,
    liveCount ? `${liveCount} ${liveCount === 1 ? 'läuft' : 'laufen'} gerade` : null,
    plannedCount ? `${plannedCount} geplant` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <main className="page">
      <Flash />
      <div className="page-head">
        <div>
          <h1 className="page-title">Turniere</h1>
          {list.length > 0 && <p className="page-sub">{sub}</p>}
        </div>
        <Link to={newHref} className="btn btn-primary">
          <Icon name="plus" size={20} strokeWidth={2.5} />
          Neues Turnier
        </Link>
      </div>

      <InstallHint />

      {featured && <Featured o={featured} format={matchSummary(settingsById[featured.id])} onDelete={onDelete} />}

      {list.length === 0 && (
        <section className="empty">
          <h2>Noch keine Turniere</h2>
          <p>Lege das erste Turnier an: Spieler auswählen, Teams auslosen und los geht's.</p>
          <Link to={newHref} className="btn btn-primary">
            <Icon name="plus" size={20} strokeWidth={2.5} />
            Neues Turnier
          </Link>
        </section>
      )}

      {rest.length > 0 && (
        <section aria-labelledby="weitere">
          <div className="list-head">
            <h2 id="weitere">{featured ? 'Weitere Turniere' : 'Alle Turniere'}</h2>
            <span>Neueste zuerst</span>
          </div>
          <ul className="tlist">
            {rest.map((o) => (
              <TournamentRow key={o.id} o={o} onDelete={onDelete} />
            ))}
          </ul>
        </section>
      )}

      {doomed && (
        <DeleteTournamentDialog
          tv={doomed}
          onClose={() => setDeleting(null)}
          onTest={() => {
            setDeleting(null)
            navigate('/', { replace: true, state: { toast: `„${doomed.t.name}“ zählt jetzt nicht mehr für die Statistik.` } })
          }}
        />
      )}
    </main>
  )
}

/** Mülleimer neben einem Turnier (nur für Veranstalter) */
function DeleteButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" className="tdel" onClick={onClick} aria-label={`${name} löschen`} title="Turnier löschen">
      <Icon name="trash" size={19} />
    </button>
  )
}

function Featured({ o, format, onDelete }: { o: Overview; format: string; onDelete?: (id: string) => void }) {
  const d = dateParts(o.date)
  const live = o.status === 'live'
  return (
    <section className="hero" aria-label={live ? 'Laufendes Turnier' : 'Nächstes Turnier'}>
      <div className="hero-main">
        <div>
          <div className="hero-top">
            <StatusPill status={o.status} />
            <span className="hero-phase">{live ? o.phase : `${d.long} · ${untilLabel(o.daysUntil)}`}</span>
          </div>
          <h2 className="hero-title">{o.name}</h2>
          <div className="meta-row">
            <span className="meta">
              <Icon name="cal" size={16} />
              {d.long}
            </span>
            <span className="meta">
              <Icon name="people" size={16} />
              {o.modeLabel} · {o.sizeLabel}
            </span>
            <span className="meta">
              <Icon name="target" size={16} />
              {o.boards} {o.boards === 1 ? 'Board' : 'Boards'} · {format}
            </span>
          </div>
        </div>
        <div className="hero-bottom">
          {o.total > 0 && <Progress done={o.done} total={o.total} label="Turnierfortschritt" />}
          <div className="hero-actions">
            <Link to={`/turnier/${o.id}`} className="btn btn-primary">
              Zum Turnier
              <Icon name="chev" size={20} strokeWidth={2.5} />
            </Link>
            {live && (
              <Link to={`/turnier/${o.id}/live`} className="btn btn-outline">
                <Icon name="tv" size={19} />
                Live-Übersicht
              </Link>
            )}
            {onDelete && <DeleteButton name={o.name} onClick={() => onDelete(o.id)} />}
          </div>
        </div>
      </div>
      <div className="hero-side">
        <div className="side-head">
          <span className="side-title">{live ? 'Jetzt live' : 'Teilnehmer'}</span>
          {live && (
            <span className="side-note">
              {o.live.length} von {o.boards} {o.boards === 1 ? 'Board' : 'Boards'} belegt
            </span>
          )}
        </div>
        {live && o.live.map((m) => <MiniMatch key={m.id} m={m} />)}
        {live && o.live.length === 0 && <p className="side-empty">Gerade läuft kein Spiel – gleich geht's weiter.</p>}
        {!live && <p className="side-empty">{o.sizeLabel} sind ausgelost. Sobald das erste Spiel beginnt, siehst du hier die Live-Spielstände.</p>}
      </div>
    </section>
  )
}

function MiniMatch({ m }: { m: LiveMatch }) {
  return (
    <div className="mini">
      <div className="mini-head">
        <span className="mini-board">
          {m.board ? `Board ${m.board}` : 'Live'} <span>· {m.label}</span>
        </span>
        <span className="mini-leg">{m.leg}</span>
      </div>
      {([0, 1] as const).map((side) => {
        const on = m.turn === side
        return (
          <div key={side} className={on ? 'mini-row is-on' : 'mini-row'}>
            <div className="mini-name">
              <Avatars players={m.sides[side].players} active={on ? m.thrower : null} />
              <span className="mini-team">{m.sides[side].name}</span>
            </div>
            <span className="mini-legs" aria-label={`${m.legs[side]} Legs`}>
              {m.legs[side]}
            </span>
            <span className="mini-rest" aria-label={`Rest ${m.rest[side]}`}>
              {m.rest[side]}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function TournamentRow({ o, onDelete }: { o: Overview; onDelete?: (id: string) => void }) {
  const d = dateParts(o.date)
  let info
  if (o.status === 'done' && o.winner) {
    info = (
      <span className="tinfo is-winner">
        <Icon name="trophy" className="gold" />
        <Avatars players={o.winner.players} size={26} />
        <span className="ellipsis">{o.winner.name}</span>
      </span>
    )
  } else if (o.status === 'planned') {
    info = (
      <span className="tinfo">
        <Icon name="cal" size={16} />
        Beginnt {untilLabel(o.daysUntil)}
      </span>
    )
  } else {
    info = (
      <span className="tinfo">
        {o.done} von {o.total} Spielen{o.status === 'live' ? ` · ${o.phase}` : ''}
      </span>
    )
  }
  return (
    <li>
      <Link to={`/turnier/${o.id}`} className={o.status === 'planned' ? 'trow is-upcoming' : 'trow'}>
        <span className="tdate" aria-hidden="true">
          <b>{d.day}</b>
          <small>{d.month}</small>
        </span>
        <span className="tmain">
          <span className="tname">{o.name}</span>
          <span className="tmeta">
            {d.long} · {o.modeLabel} · {o.sizeLabel}
          </span>
        </span>
        <span className="tinfo-cell">{info}</span>
        <span className="tstatus">
          <StatusPill status={o.status} />
        </span>
        <Icon name="chev" size={20} className="tchev" />
      </Link>
      {onDelete && <DeleteButton name={o.name} onClick={() => onDelete(o.id)} />}
    </li>
  )
}

import { useState } from 'react'
import { Link, NavLink, Route, Routes, useParams } from 'react-router-dom'
import type { TournamentView } from '../../domain/tournament'
import { dateDe, matchSummary, todayIso } from '../../lib/format'
import { summarize, untilLabel } from '../../lib/overview'
import { useAuth, useTournamentView } from '../../store/StoreContext'
import { Progress, StatusPill } from '../../ui/components'
import { Icon } from '../../ui/Icon'
import { ComingSoon } from '../ComingSoon'
import { useToast } from '../players/hooks'
import { BracketTab } from './BracketTab'
import { DeleteTournamentDialog } from './DeleteDialog'
import { GroupsTab } from './GroupsTab'
import { OverviewTab } from './OverviewTab'
import { ScheduleTab } from './ScheduleTab'
import { StatsTab } from './StatsTab'
import './tournament.css'

interface Tab {
  path: string
  label: string
  count?: number
}

function tabsFor(tv: TournamentView): Tab[] {
  const f = tv.t.settings.format
  const koPlayable = tv.matches.filter((m) => (m.plan.stage === 'ko' || m.plan.stage === 'third') && m.status !== 'bye').length
  const tabs: Tab[] = [
    { path: '', label: 'Übersicht' },
    { path: 'spielplan', label: 'Spielplan', count: tv.total },
  ]
  if (f === 'groups') tabs.push({ path: 'gruppen', label: 'Gruppen', count: tv.t.groups.length })
  if (f === 'league') tabs.push({ path: 'gruppen', label: 'Tabelle' })
  if (f !== 'league') tabs.push({ path: 'ko', label: 'K.O.-Runde', count: koPlayable })
  tabs.push({ path: 'statistik', label: 'Statistik' })
  return tabs
}

function Head({ tv, onDelete }: { tv: TournamentView; onDelete: (() => void) | null }) {
  const o = summarize(tv, todayIso())
  const phase =
    o.status === 'planned' ? `${dateDe(o.date, true)} · ${untilLabel(o.daysUntil)}` : o.status === 'done' ? (o.winner ? `Sieger: ${o.winner.name}` : '') : o.phase
  return (
    <section className="thead" aria-label="Turnier">
      <div className="thead-main">
        <div className="thead-top">
          <Link to="/" className="backlink">
            <Icon name="back" size={16} strokeWidth={2.5} />
            Alle Turniere
          </Link>
          <span className="thead-sep" aria-hidden="true" />
          <StatusPill status={o.status} />
          <span className="thead-phase">{phase}</span>
        </div>
        <h1 className="thead-title">{tv.t.name}</h1>
        <div className="meta-row">
          <span className="meta">
            <Icon name="cal" size={16} />
            {dateDe(tv.t.date, true)}
          </span>
          <span className="meta">
            <Icon name="people" size={16} />
            {o.modeLabel} · {o.sizeLabel}
            {tv.t.settings.format === 'groups' && ` · ${tv.t.groups.length} Gruppen`}
          </span>
          <span className="meta">
            <Icon name="target" size={16} />
            {o.boards} {o.boards === 1 ? 'Board' : 'Boards'} · {matchSummary(tv.t.settings)}
          </span>
        </div>
      </div>
      <div className="thead-side">
        {o.total > 0 && <Progress done={o.done} total={o.total} label="Turnierfortschritt" />}
        {(o.status !== 'done' || onDelete) && (
          <div className="thead-actions">
            {o.status !== 'done' && (
              <Link to={`/turnier/${tv.t.id}/live`} className="btn btn-outline btn-medium">
                <Icon name="tv" size={19} />
                Live-Übersicht
              </Link>
            )}
            {onDelete && (
              <button type="button" className="btn btn-outline btn-medium thead-delete" onClick={onDelete}>
                <Icon name="trash" size={18} />
                Löschen
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

export function TournamentPage() {
  const { id = '' } = useParams()
  const { tv } = useTournamentView(id)
  const { canEdit } = useAuth()
  const [deleting, setDeleting] = useState(false)
  const [toast, showToast] = useToast()

  if (tv === undefined) return <div className="page-loading">Lade Turnier …</div>
  if (tv === null) return <ComingSoon title="Turnier nicht gefunden" text="Dieses Turnier gibt es nicht (mehr)." />

  const base = `/turnier/${tv.t.id}`
  return (
    <main className="page tpage">
      <Head tv={tv} onDelete={canEdit ? () => setDeleting(true) : null} />
      <nav className="ttabs" aria-label="Turnierbereiche">
        {tabsFor(tv).map((tab) => (
          <NavLink key={tab.path} to={tab.path ? `${base}/${tab.path}` : base} end>
            {tab.label}
            {tab.count !== undefined && tab.count > 0 && <span className="ttab-count">{tab.count}</span>}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<OverviewTab tv={tv} canEdit={canEdit} />} />
        <Route path="spielplan" element={<ScheduleTab tv={tv} canEdit={canEdit} />} />
        <Route path="gruppen" element={<GroupsTab tv={tv} />} />
        <Route path="ko" element={<BracketTab tv={tv} />} />
        <Route path="statistik" element={<StatsTab tv={tv} />} />
        <Route path="*" element={<p className="muted">Diesen Bereich gibt es nicht.</p>} />
      </Routes>
      {deleting && (
        <DeleteTournamentDialog
          tv={tv}
          onClose={() => setDeleting(false)}
          onTest={() => {
            setDeleting(false)
            showToast('Zählt jetzt nicht mehr für die Statistik.')
          }}
        />
      )}
      {toast && (
        <div className="app-toast" role="status">
          {toast}
        </div>
      )}
    </main>
  )
}

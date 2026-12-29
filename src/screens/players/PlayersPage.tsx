import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { average } from '../../domain/stats'
import { nameKey } from '../../domain/tournament'
import { fmt2 } from '../../lib/format'
import { playerSummaries, type PlayerSummary, type RosterEntry } from '../../lib/players'
import { useAllTournamentViews, useAuth } from '../../store/StoreContext'
import { Flash } from '../../ui/Flash'
import { Icon } from '../../ui/Icon'
import { PhotoImg } from '../../ui/photos'
import { PlayerDialog } from './PlayerDialog'
import { rosterProblem, useRoster } from './hooks'
import { PotBadge, TitleBadge } from './shared'
import './players.css'

type Filter = 'all' | 'missing' | 'pot1' | 'pot2' | 'hidden'
type Sort = 'name' | 'tournaments' | 'avg'

const SORTS: { value: Sort; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'tournaments', label: 'Turnieren' },
  { value: 'avg', label: 'Average' },
]

export function PlayersPage() {
  const { roster, error } = useRoster()
  const views = useAllTournamentViews()
  const { canEdit } = useAuth()
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('name')
  const [query, setQuery] = useState('')
  // alte Links ?profil=<id> führen zum Profil
  const [params] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()

  const summaries = useMemo(() => (roster && views ? playerSummaries(views, roster) : undefined), [roster, views])

  const legacy = params.get('profil')
  if (legacy) return <Navigate to={`/spieler/${encodeURIComponent(legacy)}`} replace />
  if (!roster) return <div className="page-loading">Lade Spieler …</div>

  const active = roster.filter((e) => !e.hidden)
  const hidden = roster.length - active.length
  const withPhoto = active.filter((e) => e.photo).length
  const missing = active.length - withPhoto
  const count = (f: Filter) => roster.filter((e) => matches(e, f)).length

  const q = nameKey(query)
  const list = roster.filter((e) => matches(e, filter) && (!q || nameKey(e.name).includes(q))).sort((a, b) => compare(a, b, sort, summaries))

  const problem = rosterProblem(error)

  return (
    <main className="pl-page">
      <Flash />
      <div className="pl-top">
        <div className="pl-titles">
          <h1 className="pl-h1">Spieler</h1>
          <span className="pl-count">
            {active.length} Spieler · {withPhoto} mit Foto
          </span>
        </div>
        <div className="pl-tools">
          <label className="pl-search">
            <Icon name="search" size={16} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Spieler suchen" aria-label="Spieler suchen" />
          </label>
          {canEdit && (
            <>
              <Link to="/spieler/fotos" className="btn btn-outline btn-medium">
                <Icon name="cam" size={18} />
                Fotos aufnehmen
              </Link>
              <button type="button" className="btn btn-primary btn-medium" onClick={() => setAdding(true)}>
                <Icon name="plus" size={20} strokeWidth={2.5} />
                Neuer Spieler
              </button>
            </>
          )}
        </div>
      </div>

      {problem && (
        <p className="pl-problem" role="alert">
          <Icon name="warn" size={18} />
          {problem}
        </p>
      )}

      <div className="pl-bar">
        <div className="chips" role="group" aria-label="Anzeigen">
          <Chip on={filter === 'all'} onClick={() => setFilter('all')} label="Alle" n={active.length} />
          <Chip on={filter === 'missing'} onClick={() => setFilter('missing')} label="Ohne Foto" n={missing} />
          <Chip on={filter === 'pot1'} onClick={() => setFilter('pot1')} label="Lostopf 1" n={count('pot1')} />
          <Chip on={filter === 'pot2'} onClick={() => setFilter('pot2')} label="Lostopf 2" n={count('pot2')} />
          {hidden > 0 && <Chip on={filter === 'hidden'} onClick={() => setFilter('hidden')} label="Aus der Liste genommen" n={hidden} />}
        </div>
        <label className="pl-sort">
          <Icon name="sort" size={16} />
          Sortiert nach
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <Icon name="down" size={14} />
        </label>
      </div>

      {list.length > 0 ? (
        <ul className="pl-wall">
          {list.map((e) => (
            <Card key={e.id} e={e} s={summaries?.[e.id]} loading={!summaries} canEdit={canEdit} />
          ))}
          {canEdit && filter === 'all' && !q && (
            <li className="pcard-add">
              <button type="button" onClick={() => setAdding(true)}>
                <Icon name="plus" size={40} strokeWidth={2.5} />
                Neuer Spieler
              </button>
            </li>
          )}
        </ul>
      ) : (
        <div className="pl-empty">
          {roster.length === 0 ? (
            <>
              <p>Noch keine Spieler. Leg sie hier an – oder sie kommen automatisch dazu, sobald sie in einem Turnier mitspielen.</p>
              {canEdit && (
                <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
                  <Icon name="plus" size={20} strokeWidth={2.5} />
                  Neuer Spieler
                </button>
              )}
            </>
          ) : filter === 'missing' && !q ? (
            <p>Alle haben ein Foto.</p>
          ) : (
            <p>Niemand gefunden.</p>
          )}
        </div>
      )}

      <footer className="pl-legend">
        <span>
          <PotBadge pot={1} /> stärkerer Lostopf
        </span>
        <span>
          <PotBadge pot={2} /> schwächerer Lostopf
        </span>
        <span>
          <TitleBadge n={1} /> Turniersieger
        </span>
        <span className="pl-legend-note">
          {canEdit ? (
            'Tippen öffnet das Profil · Foto fehlt? Aufs Foto tippen und direkt aufnehmen'
          ) : (
            <>
              Zum Bearbeiten <Link to="/anmelden">anmelden</Link>
            </>
          )}
        </span>
      </footer>

      {adding && <PlayerDialog roster={roster} canEdit={canEdit} onClose={() => setAdding(false)} onOpen={(id) => navigate(`/spieler/${encodeURIComponent(id)}`)} />}
    </main>
  )
}

function matches(e: RosterEntry, f: Filter): boolean {
  if (f === 'hidden') return e.hidden
  if (e.hidden) return false
  if (f === 'missing') return !e.photo
  if (f === 'pot1') return e.pot === 1
  if (f === 'pot2') return e.pot === 2
  return true
}

function compare(a: RosterEntry, b: RosterEntry, sort: Sort, s: Record<string, PlayerSummary> | undefined): number {
  const byName = a.name.localeCompare(b.name, 'de')
  if (sort === 'name' || !s) return byName
  const sa = s[a.id]
  const sb = s[b.id]
  if (sort === 'tournaments') return (sb?.tournaments ?? 0) - (sa?.tournaments ?? 0) || byName
  const avg = (x: PlayerSummary | undefined) => (x && x.line.darts ? average(x.line) : -1)
  return avg(sb) - avg(sa) || byName
}

function Chip({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: string; n: number }) {
  return (
    <button type="button" className={on ? 'chip is-on' : 'chip'} aria-pressed={on} onClick={onClick}>
      {label} <span className="chip-count">{n}</span>
    </button>
  )
}

/** Spielerkarte (Entwurf K2): großes Foto mit Namen, darunter Ø, Turniere und Titel. Tippen öffnet das Profil. */
function Card({ e, s, loading, canEdit }: { e: RosterEntry; s?: PlayerSummary; loading: boolean; canEdit: boolean }) {
  const titles = s?.titles ?? 0
  const v = (x: string) => (loading ? '…' : x)
  const avg = s && s.line.darts ? fmt2(average(s.line)) : '–'
  const camera = !e.photo && canEdit && !e.hidden
  return (
    <li className={`pcard${e.photo ? '' : ' is-missing'}${titles ? ' is-champ' : ''}`}>
      <Link to={`/spieler/${encodeURIComponent(e.id)}`} className="pcard-link" aria-label={`Profil von ${e.name}`}>
        <span className="pcard-photo">
          {e.photo ? (
            <PhotoImg src={e.photo} />
          ) : (
            !camera && (
              <>
                <Icon name="cam" size={34} strokeWidth={1.6} />
                <span className="pcard-missing">Foto fehlt</span>
              </>
            )
          )}
          <span className="pcard-over">
            <span className="pcard-name">{e.name}</span>
            <span className="pcard-badges">
              <PotBadge pot={e.pot} />
              <TitleBadge n={titles} />
            </span>
          </span>
        </span>
        <span className="pcard-strip">
          <Cell label="Ø" value={v(avg)} />
          <Cell label={s?.tournaments === 1 ? 'Turnier' : 'Turniere'} value={v(String(s?.tournaments ?? 0))} />
          <Cell label={titles === 1 ? 'Titel' : 'Titel'} value={v(titles ? String(titles) : '–')} />
        </span>
      </Link>
      {/* Ohne Foto: direkt die Kamera (Fotostudio) öffnen */}
      {camera && (
        <Link to={`/spieler/fotos?id=${encodeURIComponent(e.id)}`} className="pcard-cam" aria-label={`Foto von ${e.name} aufnehmen`}>
          <Icon name="cam" size={34} strokeWidth={1.6} />
          Foto aufnehmen
        </Link>
      )}
    </li>
  )
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <span className="pcard-cell">
      <span className="pcard-cell-label">{label}</span>
      <span className="pcard-cell-value">{value}</span>
    </span>
  )
}

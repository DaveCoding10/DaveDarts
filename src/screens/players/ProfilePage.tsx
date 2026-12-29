import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { average, doubleRate, firstNine } from '../../domain/stats'
import { dateDe, fmt2, todayIso } from '../../lib/format'
import { loadWorkImage } from '../../lib/photo'
import { toSaved, type HistoryItem, type RosterEntry } from '../../lib/players'
import { buildProfile, chartAxis, profileSubline, type PlayerProfile, type ProfileChart, type Rank } from '../../lib/profile'
import { useAllTournamentViews, useAuth, useStore } from '../../store/StoreContext'
import { Icon } from '../../ui/Icon'
import { CropDialog } from './CropDialog'
import { DeletePlayerDialog } from './DeleteDialog'
import { errorText, rosterProblem, useFilePick, useRoster, useToast } from './hooks'
import { PlayerDialog } from './PlayerDialog'
import { BigPhoto, PotBadge } from './shared'
import './players.css'

/** Spielerprofil (Entwurf „Profil 1 · Steckbrief“): Kennzahlen, Verlauf, Bilanz, alle Turniere */
export function ProfilePage() {
  const { id = '' } = useParams()
  const { roster, error } = useRoster()
  const views = useAllTournamentViews()
  const { canEdit } = useAuth()
  const store = useStore()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [work, setWork] = useState<HTMLCanvasElement | null>(null)
  const [toast, showToast] = useToast()

  const entry = roster?.find((e) => e.id === id)
  const profile = useMemo(() => (entry && roster && views ? buildProfile(entry, views, roster, todayIso()) : undefined), [entry, roster, views])

  const pick = useFilePick(async (f) => {
    try {
      setWork(await loadWorkImage(f))
    } catch (e) {
      showToast(errorText(e))
    }
  })

  async function savePhoto(photo: string) {
    if (!entry) return
    setWork(null)
    try {
      await store.savePlayer(toSaved(entry, { photo }))
      showToast('Foto gespeichert')
    } catch (e) {
      showToast(errorText(e))
    }
  }

  async function restore(e: RosterEntry) {
    try {
      await store.savePlayer(toSaved(e, { hidden: false }))
    } catch (err) {
      showToast(errorText(err))
    }
  }

  if (!roster) return <div className="page-loading">Lade Spieler …</div>
  if (!entry)
    return (
      <main className="pl-page pf-page">
        <BackLink />
        <div className="pl-empty">
          <p>Diesen Spieler gibt es nicht (mehr).</p>
          <Link to="/spieler" className="btn btn-primary">
            Zu allen Spielern
          </Link>
        </div>
      </main>
    )

  const problem = rosterProblem(error)
  const p = profile

  return (
    <main className="pl-page pf-page">
      {pick.input}
      <div className="pf-top">
        <BackLink />
        {canEdit && (
          <div className="pf-tools">
            <button type="button" className="btn btn-outline btn-small" onClick={() => pick.open(false)}>
              <Icon name="cam" size={18} />
              {entry.photo ? 'Foto ändern' : 'Foto hinzufügen'}
            </button>
            <button type="button" className="btn btn-outline btn-small" onClick={() => setEditing(true)}>
              <Icon name="pen" size={17} />
              Bearbeiten
            </button>
            {!entry.hidden && (
              <button type="button" className="btn btn-outline btn-small" onClick={() => setDeleting(true)}>
                <Icon name="trash" size={17} />
                Löschen
              </button>
            )}
          </div>
        )}
      </div>

      {problem && (
        <p className="pl-problem" role="alert">
          <Icon name="warn" size={18} />
          {problem}
        </p>
      )}

      {entry.hidden && (
        <p className="pf-hidden" role="status">
          <Icon name="info" size={18} />
          Aus der Spielerliste genommen – steht bei neuen Turnieren nicht mehr zur Auswahl.
          {canEdit && (
            <button type="button" className="btn btn-outline btn-mini" onClick={() => restore(entry)}>
              Wieder aufnehmen
            </button>
          )}
        </p>
      )}

      <section className="pf-hero" aria-labelledby="pf-name">
        <div className="pf-photo">
          {!entry.photo && canEdit ? (
            <button type="button" className="pl-photo is-missing is-add" onClick={() => pick.open(false)}>
              <Icon name="cam" size={40} strokeWidth={1.6} />
              <span>Foto hinzufügen</span>
            </button>
          ) : (
            <BigPhoto src={entry.photo} />
          )}
        </div>
        <div className="pf-hero-main">
          {(entry.pot === 1 || entry.pot === 2 || (p && p.titles > 0)) && (
            <div className="pf-badges">
              {(entry.pot === 1 || entry.pot === 2) && (
                <span className="pf-pot">
                  <PotBadge pot={entry.pot} />
                  Lostopf {entry.pot}
                </span>
              )}
              {p && p.titles > 0 && (
                <span className="pf-titles">
                  <Icon name="trophy" size={16} />
                  {p.titles === 1 ? 'Turniersieger' : `${p.titles}× Turniersieger`}
                </span>
              )}
            </div>
          )}
          <h1 id="pf-name" className="pf-name">
            {entry.name}
          </h1>
          <p className="pf-sub">{p ? profileSubline(p) : '\u00a0'}</p>
          {p ? <Kpis p={p} /> : <div className="pf-kpis is-loading" />}
        </div>
      </section>

      {p && p.tournaments > 0 && (
        <>
          <div className="pf-row">
            <ChartCard chart={p.chart} />
            <Bilanz p={p} />
          </div>
          <History items={p.history} />
        </>
      )}
      {p && p.tournaments === 0 && (
        <section className="pf-card">
          <p className="pf-empty">Noch in keinem Turnier. Sobald {entry.name} mitspielt, stehen hier Average, Finishes und alle Turniere.</p>
        </section>
      )}

      {toast && (
        <div className="ps-toast" role="status">
          {toast}
        </div>
      )}

      {deleting && <DeletePlayerDialog entry={entry} tournaments={p?.tournaments ?? 0} onClose={() => setDeleting(false)} />}

      {editing && (
        <PlayerDialog
          entry={entry}
          summary={p ? { tournaments: p.tournaments, titles: p.titles, line: p.line, history: p.history } : undefined}
          roster={roster}
          canEdit={canEdit}
          onClose={() => setEditing(false)}
          onRemoved={() => navigate('/spieler')}
          onOpen={(other) => {
            setEditing(false)
            navigate(`/spieler/${encodeURIComponent(other)}`)
          }}
        />
      )}
      {work && <CropDialog source={work} name={entry.name} onCancel={() => setWork(null)} onDone={savePhoto} onRetake={() => pick.open(true)} onOtherFile={() => pick.open(false)} />}
    </main>
  )
}

function BackLink() {
  return (
    <Link to="/spieler" className="pf-back">
      <Icon name="back" size={18} strokeWidth={2.5} />
      Alle Spieler
    </Link>
  )
}

// ---------------------------------------------------------------------------
// Kennzahlen

const place = (r: Rank | null, unit = 'Spielern') => (r ? `Platz ${r.place} von ${r.of}${unit ? ` ${unit}` : ''}` : '')

function Kpis({ p }: { p: PlayerProfile }) {
  const l = p.line
  const none = !l.darts
  const avgSub = p.rankAvg ? place(p.rankAvg) : none ? 'noch keine Würfe' : `in der Rangliste ab ${p.minGames} ${p.minGames === 1 ? 'Spiel' : 'Spielen'}`
  const rate = doubleRate(l)
  return (
    <div className="pf-kpis">
      <Kpi label="Average" value={none ? '–' : fmt2(average(l))} sub={avgSub} lead first={p.rankAvg?.place === 1} />
      <Kpi label="First 9" value={l.f9Darts ? fmt2(firstNine(l)) : '–'} sub={p.rankF9 ? place(p.rankF9, '') : 'Ø der ersten 9 Darts je Leg'} first={p.rankF9?.place === 1} />
      <Kpi
        label="Doppelquote"
        value={l.doubleDarts ? String(Math.round(rate * 100)) : '–'}
        unit={l.doubleDarts ? '%' : undefined}
        sub={l.doubleDarts ? `${l.checkouts} ${l.checkouts === 1 ? 'Checkout' : 'Checkouts'} aus ${l.doubleDarts} Darts` : 'noch kein Dart aufs Doppel'}
      />
      <Kpi label="Höchstes Finish" value={l.highFinish ? String(l.highFinish) : '–'} sub={p.highFinishAt || 'noch kein Checkout'} />
      <Kpi label="180er" value={String(l.t180)} sub={p.rank180 ? `Platz ${p.rank180.place}${p.last180At ? ` · zuletzt: ${p.last180At}` : ''}` : 'noch keine'} first={p.rank180?.place === 1} />
      <Kpi label="Bestes Leg" value={l.bestLeg ? String(l.bestLeg) : '–'} sub={l.bestLeg ? `Darts${p.bestLegAt ? ` · ${p.bestLegAt}` : ''}` : 'noch kein Leg gewonnen'} />
    </div>
  )
}

function Kpi({ label, value, unit, sub, lead, first }: { label: string; value: string; unit?: string; sub: string; lead?: boolean; first?: boolean }) {
  return (
    <div className={lead ? 'pf-kpi is-lead' : 'pf-kpi'}>
      <span className="pf-label">{label}</span>
      <span className="pf-kpi-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      <span className={first ? 'pf-kpi-sub is-first' : 'pf-kpi-sub'}>{sub}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Average-Verlauf (eine Reihe, eine Farbe: beschriftet sind nur der Bestwert und das Neueste)

function ChartCard({ chart }: { chart: ProfileChart | null }) {
  if (!chart)
    return (
      <section className="pf-card">
        <h2 className="pf-h2">Average</h2>
        <p className="pf-empty">Noch keine Würfe eingetragen.</p>
      </section>
    )
  const values = chart.bars.map((b) => b.value)
  const { lo, hi, ticks } = chartAxis(values)
  const pos = (v: number) => ((v - lo) / (hi - lo)) * 100
  const bestIdx = values.indexOf(Math.max(...values))
  const lastIdx = values.length - 1
  const every = Math.ceil(chart.bars.length / 12)
  const note = chart.mode === 'tournaments' ? `Bestwert ${fmt2(values[bestIdx])}` : `${values.length} ${values.length === 1 ? 'Spiel' : 'Spiele'} · Bestwert ${fmt2(values[bestIdx])}`
  return (
    <section className="pf-card pf-chart-card">
      <div className="pf-card-head">
        <h2 className="pf-h2">{chart.title}</h2>
        <span className="pf-note">{note}</span>
      </div>
      <div className="pf-chart">
        <div className="pf-plot">
          {ticks.map((t) => (
            <span key={t} className={t === lo ? 'pf-tick is-base' : 'pf-tick'} style={{ top: `${100 - pos(t)}%` }}>
              <span>{t}</span>
            </span>
          ))}
          <ol className="pf-bars" aria-label={chart.title} style={{ gridTemplateColumns: `repeat(${chart.bars.length}, minmax(0, 1fr))` }}>
            {chart.bars.map((b, i) => (
              <li key={i} className="pf-col" tabIndex={0} aria-label={b.full}>
                <span className="pf-bar" style={{ height: `${Math.max(1.5, pos(b.value))}%` }}>
                  {(i === bestIdx || i === lastIdx) && <span className="pf-bar-val">{fmt2(b.value)}</span>}
                </span>
                <span className="pf-tip" aria-hidden="true">
                  {b.full}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="pf-xlabels" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${chart.bars.length}, minmax(0, 1fr))` }}>
          {chart.bars.map((b, i) => (
            <span key={i}>{i % every === 0 || i === lastIdx ? b.label : ''}</span>
          ))}
        </div>
        {chart.mode === 'matches' && <span className="pf-xcap">Spiele in der Reihenfolge, in der sie gespielt wurden</span>}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Bilanz

function Bilanz({ p }: { p: PlayerProfile }) {
  const l = p.line
  const legs = l.legsWon + l.legsLost
  return (
    <section className="pf-card pf-bilanz">
      <h2 className="pf-h2">Bilanz</h2>
      <div className="pf-trio">
        <Big label="Spiele" value={l.matches} />
        <Big label="Siege" value={l.won} />
        <Big label="Niederlagen" value={l.lost} />
      </div>
      <Meter label="Siegquote" text={l.matches ? `${Math.round((l.won / l.matches) * 100)} %` : '–'} frac={l.matches ? l.won / l.matches : 0} />
      <Meter label="Legs gewonnen" text={legs ? `${l.legsWon} : ${l.legsLost}` : '–'} frac={legs ? l.legsWon / legs : 0} />
      {l.highScore > 0 && (
        <p className="pf-line">
          Höchste Aufnahme <strong>{l.highScore}</strong>
          {l.t140 + l.t100 > 0 && (
            <>
              {' '}
              · 140+ <strong>{l.t140}</strong> · 100+ <strong>{l.t100}</strong>
            </>
          )}
        </p>
      )}
      <PartnerLine partners={p.partners} />
    </section>
  )
}

function PartnerLine({ partners }: { partners: PlayerProfile['partners'] }) {
  if (!partners.length) return null
  const top = partners[0]
  if (top.tournaments >= 2)
    return (
      <p className="pf-line">
        Am häufigsten im Team mit <strong>{top.name}</strong> ({top.tournaments} Turniere{top.titles > 0 ? `, ${top.titles} Titel` : ''})
      </p>
    )
  const shown = partners.slice(0, 4)
  const rest = partners.length - shown.length
  return (
    <p className="pf-line">
      Im Team mit{' '}
      {shown.map((m, i) => (
        <span key={m.name}>
          {i > 0 && (i === shown.length - 1 && !rest ? ' und ' : ', ')}
          <strong>{m.name}</strong>
        </span>
      ))}
      {rest > 0 && ` und ${rest} weiteren`}
    </p>
  )
}

function Big({ label, value }: { label: string; value: number }) {
  return (
    <div className="pf-big">
      <span className="pf-label">{label}</span>
      <span className="pf-big-value">{value}</span>
    </div>
  )
}

function Meter({ label, text, frac }: { label: string; text: string; frac: number }) {
  return (
    <div className="pf-meter">
      <div className="pf-meter-head">
        <span>{label}</span>
        <strong>{text}</strong>
      </div>
      <span className="pf-meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}>
        <span style={{ width: `${frac * 100}%` }} />
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Alle Turniere

function History({ items }: { items: HistoryItem[] }) {
  return (
    <section className="pf-card">
      <div className="pf-card-head">
        <h2 className="pf-h2">Turniere</h2>
        <span className="pf-note">neueste zuerst · Tippen öffnet das Turnier</span>
      </div>
      <div className="pf-table-wrap">
        <table className="pf-table">
          <thead>
            <tr>
              <th scope="col">Datum</th>
              <th scope="col">Turnier</th>
              <th scope="col" className="pf-col-team">
                Team
              </th>
              <th scope="col">Ergebnis</th>
              <th scope="col" className="is-num">
                Ø
              </th>
              <th scope="col" className="is-num pf-col-games">
                Spiele
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((h) => (
              <tr key={h.tid}>
                <td className="pf-date">{dateDe(h.date)}</td>
                <th scope="row">
                  <Link to={`/turnier/${h.tid}`}>{h.name}</Link>
                  {h.test && <span className="pf-test">Test · zählt nicht</span>}
                </th>
                <td className="pf-col-team">{h.team ? (h.partner ? `mit ${h.partner}` : 'Zweier') : 'Einzel'}</td>
                <td>
                  <Result h={h} />
                </td>
                <td className="is-num is-strong">{h.line.darts ? fmt2(average(h.line)) : '–'}</td>
                <td className="is-num pf-col-games">{h.line.matches}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Result({ h }: { h: HistoryItem }) {
  if (h.running) return <span className="pl-live">Live</span>
  return (
    <span className={h.win ? 'pf-res is-win' : 'pf-res'}>
      {h.win && <Icon name="trophy" size={14} />}
      {h.result}
    </span>
  )
}

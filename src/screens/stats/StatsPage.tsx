import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { StatsBy } from '../../domain/tournament'
import { average } from '../../domain/stats'
import { buildAllStats, profileLink, RECORD_KINDS, recordValue, recordWhen, statsLine, type AllStats, type HallCard, type NextUp, type RecordBoard, type RecordKind, type TableRow } from '../../lib/allstats'
import { dateDe, fmt2, todayIso } from '../../lib/format'
import { buildRoster } from '../../lib/players'
import { useAllTournamentViews, useAuth, usePlayers, useTournaments } from '../../store/StoreContext'
import { Avatars } from '../../ui/components'
import { Segmented } from '../../ui/controls'
import { Icon } from '../../ui/Icon'
import { usePhotoOf } from '../../ui/photoContext'
import { PhotoImg } from '../../ui/photos'
import { TitleBadge } from '../players/shared'
import { CountedDialog, RecordsDialog, TableDialog } from './dialogs'
import './stats.css'

type Open = { kind: 'records'; rec: RecordKind } | { kind: 'table' } | { kind: 'counted' } | null

export function StatsPage() {
  const views = useAllTournamentViews()
  const tournaments = useTournaments()
  const { players } = usePlayers()
  const { canEdit } = useAuth()
  const [by, setBy] = useState<StatsBy>('player')
  const [tid, setTid] = useState('')
  const [open, setOpen] = useState<Open>(null)

  const roster = useMemo(() => buildRoster(players ?? [], tournaments ?? []), [players, tournaments])
  // Turniere zur Auswahl: alle, die mitzählen und in denen schon gespielt wurde
  const choices = useMemo(
    () => (views ?? []).filter((tv) => !tv.t.noStats && tv.matches.some((m) => (m.state?.visits.length ?? 0) > 0)).map((tv) => tv.t),
    [views],
  )
  const only = choices.some((t) => t.id === tid) ? tid : ''
  const teamsPossible = choices.some((t) => t.mode === 'team' && (!only || t.id === only))
  const mode: StatsBy = teamsPossible ? by : 'player'
  const stats = useMemo(() => (views ? buildAllStats(views, roster, mode, only || null, todayIso()) : undefined), [views, roster, mode, only])

  if (!stats || !views) return <div className="page-loading">Lade …</div>

  const counted = views.length - stats.excluded.length
  return (
    <main className="st-page">
      <div className="st-top">
        <div className="st-titles">
          <h1 className="st-h1">Statistiken</h1>
          <span className="st-count">{statsLine(stats)}</span>
        </div>
        {choices.length > 0 && (
          <div className="st-tools">
            {teamsPossible && (
              <Segmented
                label="Statistik für"
                value={mode}
                onChange={setBy}
                options={[
                  { value: 'player', label: 'Spieler' },
                  { value: 'participant', label: 'Teams' },
                ]}
              />
            )}
            <label className="st-select">
              <span className="sr-only">Turnier</span>
              <select value={only} onChange={(e) => setTid(e.target.value)}>
                <option value="">Alle Turniere</option>
                {choices.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <Icon name="down" size={16} strokeWidth={2.4} />
            </label>
          </div>
        )}
      </div>

      {stats.excluded.length > 0 && (
        <div className="st-hint" role="note">
          <Icon name="info" size={18} />
          <span>
            <strong>{stats.excluded.length === 1 ? '1 Testturnier zählt nicht mit.' : `${stats.excluded.length} Testturniere zählen nicht mit.`}</strong>{' '}
            Ihre Ergebnisse stehen nur auf der Turnierseite.
          </span>
          <button type="button" className="st-link" onClick={() => setOpen({ kind: 'counted' })}>
            {canEdit ? 'Ändern' : 'Anzeigen'}
            <Icon name="chev" size={14} strokeWidth={2.5} />
          </button>
        </div>
      )}

      {stats.tournaments === 0 ? (
        <Empty next={stats.next} />
      ) : (
        <div className="st-body">
          <div className="st-left">
            <Hall stats={stats} />
            <section className="st-card st-recs-card" aria-labelledby="st-recs-h">
              <div className="st-card-head">
                <h2 id="st-recs-h" className="st-h2">
                  Rekorde
                </h2>
                <span className="st-note">Antippen zeigt die Bestenliste</span>
              </div>
              <div className="st-recs">
                {RECORD_KINDS.map((k) => (
                  <RecordTile key={k} board={stats.records[k]} onOpen={() => setOpen({ kind: 'records', rec: k })} />
                ))}
              </div>
            </section>
          </div>
          <Ranking stats={stats} team={mode === 'participant'} onAll={() => setOpen({ kind: 'table' })} />
        </div>
      )}

      {stats.excluded.length === 0 && canEdit && views.length > 0 && (
        <footer className="st-foot">
          <span>{counted === 1 ? 'Das Turnier zählt mit.' : `Alle ${counted} Turniere zählen mit.`}</span>
          <button type="button" className="st-link" onClick={() => setOpen({ kind: 'counted' })}>
            Testturniere ausnehmen
            <Icon name="chev" size={14} strokeWidth={2.5} />
          </button>
        </footer>
      )}

      {open?.kind === 'records' && <RecordsDialog stats={stats} kind={open.rec} onKind={(rec) => setOpen({ kind: 'records', rec })} onClose={() => setOpen(null)} />}
      {open?.kind === 'table' && <TableDialog stats={stats} team={mode === 'participant'} onClose={() => setOpen(null)} />}
      {open?.kind === 'counted' && <CountedDialog views={views} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </main>
  )
}

// ---------------------------------------------------------------- Ruhmeshalle

/** Foto im Hochformat, sonst Umriss */
export function HallPhoto({ name }: { name: string }) {
  const src = usePhotoOf()(name)
  return (
    <span className={src ? 'st-photo has-photo' : 'st-photo'}>
      {src ? (
        <PhotoImg src={src} />
      ) : (
        <svg viewBox="0 0 100 125" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
          <circle cx="50" cy="50" r="19" />
          <path d="M10 125 C10 96 28 80 50 80 C72 80 90 96 90 125 Z" />
        </svg>
      )}
    </span>
  )
}

const shortDate = (iso: string) => dateDe(iso).slice(0, 6)

function Hall({ stats }: { stats: AllStats }) {
  const { hall, next } = stats
  const defend = next && hall[0] && next.date >= hall[0].date ? next : null
  return (
    <section className="st-card st-hall-card" aria-labelledby="st-hall-h">
      <div className="st-card-head">
        <h2 id="st-hall-h" className="st-h2">
          Ruhmeshalle
        </h2>
        <span className="st-note">{hall.length > 1 ? 'Alle Turniersiege, das neueste zuerst' : hall.length === 1 ? 'Der erste Turniersieg' : 'Noch kein Turnier beendet'}</span>
      </div>
      <ol className="st-hall">
        {next && <NextCard next={next} />}
        {hall.map((h, i) => (
          <ChampCard key={h.tid} h={h} defend={i === 0 ? defend : null} />
        ))}
        {!next && hall.length === 0 && (
          <li className="st-champ is-next">
            <Icon name="trophy" size={32} strokeWidth={1.6} />
            <span className="st-next-title">Noch offen</span>
            <span className="st-next-text">Sobald ein Turnier beendet ist, steht hier der Sieger.</span>
          </li>
        )}
      </ol>
    </section>
  )
}

function ChampCard({ h, defend }: { h: HallCard; defend: NextUp | null }) {
  const year = h.date.slice(0, 4)
  const short = h.name.replace(/\s*\d{4}\s*$/, '').replace(/s?turnier$/i, '') || h.name
  return (
    <li className={defend ? 'st-champ is-latest' : 'st-champ'}>
      <Link to={`/turnier/${h.tid}`} className="st-champ-link" aria-label={`${h.name}: gewonnen von ${h.champions.join(' und ')}`}>
        <span className="st-champ-year">
          <strong>{year}</strong>
          <span>{short}</span>
        </span>
        <span className="st-champ-photos">
          {h.champions.map((n) => (
            <HallPhoto key={n} name={n} />
          ))}
        </span>
        <span className="st-champ-names">{h.champions.join(' & ')}</span>
        <span className="st-champ-final">
          {h.team ? 'Zweier' : 'Einzel'} · {h.final}
        </span>
        {defend && <span className="st-champ-flag">{defend.live ? 'Verteidigen gerade' : `Verteidigen am ${shortDate(defend.date)}`}</span>}
      </Link>
    </li>
  )
}

function NextCard({ next }: { next: NextUp }) {
  return (
    <li className="st-champ is-next">
      <Link to={next.live ? `/turnier/${next.tid}/live` : `/turnier/${next.tid}`} className="st-champ-link">
        <Icon name="trophy" size={32} strokeWidth={1.6} />
        <span className="st-next-title">{next.live ? 'Läuft gerade' : 'Als Nächstes'}</span>
        <span className="st-next-text">
          {next.name}
          <br />
          {next.live ? 'Wer holt den Titel?' : dateDe(next.date)}
        </span>
        <span className="st-link">
          {next.live ? 'Live ansehen' : 'Zum Turnier'}
          <Icon name="chev" size={14} strokeWidth={2.5} />
        </span>
      </Link>
    </li>
  )
}

// ---------------------------------------------------------------- Rekorde

function RecordTile({ board, onOpen }: { board: RecordBoard; onOpen: () => void }) {
  const top = board.entries[0]
  const tie = board.entries.filter((e) => top && e.value === top.value).length - 1
  return (
    <button type="button" className={top ? 'st-rec' : 'st-rec is-empty'} onClick={onOpen}>
      {top ? <Avatars players={top.who.players} size={top.who.players.length > 1 ? 38 : 46} /> : <span className="st-rec-none" aria-hidden="true" />}
      <span className="st-rec-text">
        <span className="st-rec-label">{board.title}</span>
        <span className="st-rec-value">{top ? recordValue(board.kind, top.value) : '–'}</span>
        <span className="st-rec-who">{top ? top.who.name : 'Noch kein Wert'}</span>
        <span className="st-rec-when">
          {top ? recordWhen(board) : ''}
          {tie > 0 && ` · ${tie === 1 ? 'noch 1× erreicht' : `noch ${tie}× erreicht`}`}
        </span>
      </span>
    </button>
  )
}

// ---------------------------------------------------------------- Ewige Tabelle

function Ranking({ stats, team, onAll }: { stats: AllStats; team: boolean; onAll: () => void }) {
  const ranked = stats.rows.filter((r) => r.ranked)
  const top = ranked.slice(0, 10)
  return (
    <section className="st-card st-rank-card" aria-labelledby="st-rank-h">
      <div className="st-card-head">
        <h2 id="st-rank-h" className="st-h2">
          Ewige Tabelle
        </h2>
        <span className="st-note">{ranked.length > 10 ? 'Top 10' : team ? 'Teams' : 'Spieler'}</span>
      </div>
      <ol className={team ? 'st-ranks is-team' : 'st-ranks'}>
        {top.map((r, i) => (
          <RankRow key={r.who.key} r={r} rank={i + 1} team={team} />
        ))}
      </ol>
      <div className="st-rank-foot">
        <span className="st-note">{stats.minGames > 1 ? `nach Ø · ab ${stats.minGames} Spielen` : 'nach Ø'}</span>
        <button type="button" className="st-link" onClick={onAll}>
          {team ? `Alle ${stats.rows.length} Teams` : `Alle ${stats.rows.length} Spieler`}
          <Icon name="chev" size={14} strokeWidth={2.5} />
        </button>
      </div>
    </section>
  )
}

function RankRow({ r, rank, team }: { r: TableRow; rank: number; team: boolean }) {
  const to = profileLink(r.who.key)
  const inner = (
    <>
      <span className="st-top-rank">{rank}</span>
      <Avatars players={r.who.players} size={30} />
      <span className="st-top-name">
        {team && r.who.players.length > 1 ? (
          <span className="st-top-team">
            {r.who.players.map((n, i) => (
              <span key={n} className="ellipsis">
                {n}
                {i < r.who.players.length - 1 ? ' &' : ''}
              </span>
            ))}
          </span>
        ) : (
          <span className="ellipsis">{r.who.name}</span>
        )}
        <TitleBadge n={r.titles} />
      </span>
      {!team && <span className="st-top-turn">{r.tournaments} Turn.</span>}
      <span className="st-top-avg">{fmt2(average(r.line))}</span>
    </>
  )
  return (
    <li className={rank === 1 ? 'st-top-row is-first' : 'st-top-row'}>
      {to ? (
        <Link to={to} className="st-top-in" aria-label={`${rank}. ${r.who.name}, Durchschnitt ${fmt2(average(r.line))} – Profil öffnen`}>
          {inner}
        </Link>
      ) : (
        <span className="st-top-in">{inner}</span>
      )}
    </li>
  )
}

// ---------------------------------------------------------------- Noch keine Daten

function Empty({ next }: { next: NextUp | null }) {
  return (
    <section className="st-card st-empty">
      <Icon name="chart" size={40} strokeWidth={1.6} />
      <h2 className="st-h2">Noch keine Statistik</h2>
      <p>Sobald im ersten Turnier Aufnahmen eingetragen sind, stehen hier die Ruhmeshalle, die Rekorde und die Ewige Tabelle.</p>
      {next ? (
        <Link to={`/turnier/${next.tid}`} className="btn btn-primary btn-medium">
          {next.name}
          <Icon name="chev" size={18} strokeWidth={2.5} />
        </Link>
      ) : (
        <Link to="/" className="btn btn-outline btn-medium">
          Zu den Turnieren
        </Link>
      )}
    </section>
  )
}


import { useState } from 'react'
import { Link } from 'react-router-dom'
import { average, doubleRate, firstNine } from '../../domain/stats'
import type { TournamentView } from '../../domain/tournament'
import type { ID, Tournament } from '../../domain/types'
import { profileLink, RECORD_KINDS, recordValue, type AllStats, type RecordKind, type TableRow } from '../../lib/allstats'
import { dateDe, fmt2, pct } from '../../lib/format'
import { useStore } from '../../store/StoreContext'
import { Avatars } from '../../ui/components'
import { Switch } from '../../ui/controls'
import { Dialog } from '../../ui/Dialog'
import { Icon } from '../../ui/Icon'

const MATCH_BASED: RecordKind[] = ['finish', 'matchAvg', 'leg']

// ---------------------------------------------------------------- Bestenliste zu einem Rekord

export function RecordsDialog({ stats, kind, onKind, onClose }: { stats: AllStats; kind: RecordKind; onKind: (k: RecordKind) => void; onClose: () => void }) {
  const board = stats.records[kind]
  const byMatch = MATCH_BASED.includes(kind)
  return (
    <Dialog title="Bestenliste" sub={`Die zehn besten Werte · ${stats.tournaments === 1 ? 'aus 1 Turnier' : `aus ${stats.tournaments} Turnieren`}`} onClose={onClose} className="dlg-best" labelId="st-best-h">
      <div className="st-best">
        <div className="seg st-best-tabs" role="radiogroup" aria-label="Rekord">
          {RECORD_KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={k === kind} className={k === kind ? 'seg-opt is-on' : 'seg-opt'} onClick={() => onKind(k)}>
              {stats.records[k].title}
            </button>
          ))}
        </div>
        {board.entries.length ? (
          <ol className="st-best-list">
            {board.entries.map((e, i) => {
              const sub = byMatch && e.moment ? `gegen ${e.moment.vs}` : (e.note ?? '')
              const when = byMatch && e.moment ? `${e.moment.tournament} · ${e.moment.stage}` : ''
              const to = byMatch && e.moment ? `/turnier/${e.moment.tid}` : profileLink(e.who.key)
              const inner = (
                <>
                  <span className="st-best-rank">{i + 1}</span>
                  <Avatars players={e.who.players} size={32} />
                  <span className="st-best-who">
                    <strong className="ellipsis">{e.who.name}</strong>
                    <span className="ellipsis">{sub}</span>
                  </span>
                  <span className="st-best-when">{when}</span>
                  <span className="st-best-value">{recordValue(kind, e.value)}</span>
                </>
              )
              return (
                <li key={`${e.who.key}-${e.seq}-${i}`} className={i === 0 ? 'st-best-row is-first' : 'st-best-row'}>
                  {to ? (
                    <Link to={to} className="st-best-in">
                      {inner}
                    </Link>
                  ) : (
                    <span className="st-best-in">{inner}</span>
                  )}
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="st-best-empty">Hier gibt es noch keinen Wert.</p>
        )}
        <p className="st-best-note">
          <Icon name="info" size={16} />
          <span>
            {board.rule ? `${board.rule} ` : ''}
            {byMatch ? 'Bei gleichen Werten steht oben, wer es zuerst geschafft hat. Antippen öffnet das Turnier.' : 'Antippen öffnet das Profil.'}
          </span>
        </p>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Ewige Tabelle, alle Spalten

type ColKey = 'tournaments' | 'titles' | 'matches' | 'wins' | 'legs' | 'avg' | 'f9' | 't180' | 't140' | 't100' | 'finish' | 'doubles' | 'leg'

const COLS: { key: ColKey; label: string; title: string; value: (r: TableRow) => number | null; show: (r: TableRow) => string; low?: boolean }[] = [
  { key: 'tournaments', label: 'Turn.', title: 'Turniere', value: (r) => r.tournaments, show: (r) => String(r.tournaments) },
  { key: 'titles', label: 'Titel', title: 'Turniersiege', value: (r) => r.titles, show: (r) => (r.titles ? String(r.titles) : '–') },
  { key: 'matches', label: 'Spiele', title: 'Spiele', value: (r) => r.line.matches, show: (r) => String(r.line.matches) },
  { key: 'wins', label: 'S:N', title: 'Siege und Niederlagen', value: (r) => (r.line.matches ? r.line.won / r.line.matches : null), show: (r) => `${r.line.won}:${r.line.lost}` },
  { key: 'legs', label: 'Legs', title: 'Legs gewonnen und verloren', value: (r) => r.line.legsWon - r.line.legsLost, show: (r) => `${r.line.legsWon}:${r.line.legsLost}` },
  { key: 'avg', label: 'Ø', title: 'Durchschnitt je Aufnahme', value: (r) => (r.line.darts ? average(r.line) : null), show: (r) => (r.line.darts ? fmt2(average(r.line)) : '–') },
  { key: 'f9', label: 'First 9', title: 'Durchschnitt der ersten neun Darts', value: (r) => (r.line.f9Darts ? firstNine(r.line) : null), show: (r) => (r.line.f9Darts ? fmt2(firstNine(r.line)) : '–') },
  { key: 't180', label: '180', title: '180er', value: (r) => r.line.t180, show: (r) => (r.line.t180 ? String(r.line.t180) : '–') },
  { key: 't140', label: '140+', title: 'Aufnahmen ab 140', value: (r) => r.line.t140, show: (r) => (r.line.t140 ? String(r.line.t140) : '–') },
  { key: 't100', label: '100+', title: 'Aufnahmen ab 100', value: (r) => r.line.t100, show: (r) => (r.line.t100 ? String(r.line.t100) : '–') },
  { key: 'finish', label: 'Finish', title: 'Höchstes Finish', value: (r) => r.line.highFinish || null, show: (r) => (r.line.highFinish ? String(r.line.highFinish) : '–') },
  { key: 'doubles', label: 'Doppel', title: 'Doppelquote', value: (r) => (r.line.doubleDarts ? doubleRate(r.line) : null), show: (r) => (r.line.doubleDarts ? pct(doubleRate(r.line)) : '–') },
  { key: 'leg', label: 'Best. Leg', title: 'Kürzestes gewonnenes Leg in Darts', value: (r) => r.line.bestLeg, show: (r) => (r.line.bestLeg ? String(r.line.bestLeg) : '–'), low: true },
]

function sortRows(rows: TableRow[], key: ColKey): TableRow[] {
  const col = COLS.find((c) => c.key === key)!
  return [...rows].sort((a, b) => {
    const x = col.value(a)
    const y = col.value(b)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    return (col.low ? x - y : y - x) || average(b.line) - average(a.line)
  })
}

export function TableDialog({ stats, team, onClose }: { stats: AllStats; team: boolean; onClose: () => void }) {
  const [sort, setSort] = useState<ColKey>('avg')
  const ranked = sortRows(
    stats.rows.filter((r) => r.ranked),
    sort,
  )
  const rest = sortRows(
    stats.rows.filter((r) => !r.ranked),
    sort,
  )
  const head = (
    <tr>
      <th scope="col" className="c-rank">
        <span className="sr-only">Platz</span>
      </th>
      <th scope="col" className="c-name">
        {team ? 'Team' : 'Spieler'}
      </th>
      {COLS.map((c) => (
        <th key={c.key} scope="col" aria-sort={sort === c.key ? (c.low ? 'ascending' : 'descending') : undefined}>
          <button type="button" className={sort === c.key ? 'st-th is-on' : 'st-th'} title={`Sortieren nach: ${c.title}`} onClick={() => setSort(c.key)}>
            {c.label}
            {sort === c.key && <Icon name="down" size={12} strokeWidth={3} />}
          </button>
        </th>
      ))}
    </tr>
  )
  const line = (r: TableRow, i: number | null) => {
    const to = profileLink(r.who.key)
    return (
      <tr key={r.who.key} className={i === null ? 'is-unranked' : undefined}>
        <td className="c-rank">{i === null ? '' : i + 1}</td>
        <th scope="row" className="c-name">
          <span className="st-table-who">
            <Avatars players={r.who.players} size={24} />
            {to ? (
              <Link to={to} className="ellipsis">
                {r.who.name}
              </Link>
            ) : (
              <span className="ellipsis">{r.who.name}</span>
            )}
          </span>
        </th>
        {COLS.map((c) => (
          <td key={c.key} className={sort === c.key ? 'is-sorted' : undefined}>
            {c.show(r)}
          </td>
        ))}
      </tr>
    )
  }
  return (
    <Dialog title="Ewige Tabelle" sub={`${stats.rows.length} ${team ? 'Teams' : 'Spieler'} · Spaltenkopf antippen zum Sortieren`} onClose={onClose} className="dlg-table" labelId="st-table-h">
      <div className="st-table-wrap">
        <table className="st-table">
          <thead>{head}</thead>
          <tbody>
            {ranked.map((r, i) => line(r, i))}
            {rest.length > 0 && (
              <tr className="st-table-sep">
                <td colSpan={COLS.length + 2}>{`Weniger als ${stats.minGames} Spiele – noch ohne Platz`}</td>
              </tr>
            )}
            {rest.map((r) => line(r, null))}
          </tbody>
        </table>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Welche Turniere zählen?

export function CountedDialog({ views, canEdit, onClose }: { views: TournamentView[]; canEdit: boolean; onClose: () => void }) {
  const store = useStore()
  const [busy, setBusy] = useState<ID | null>(null)
  const [error, setError] = useState('')
  const toggle = async (t: Tournament, on: boolean) => {
    setBusy(t.id)
    setError('')
    try {
      const next: Tournament = { ...t, updatedAt: Date.now() }
      if (on) delete next.noStats
      else next.noStats = true
      await store.saveTournament(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  const list = [...views].sort((a, b) => b.t.date.localeCompare(a.t.date) || b.t.createdAt - a.t.createdAt)
  return (
    <Dialog title="Welche Turniere zählen?" sub="Testturniere ausschalten – dann zählen sie nirgends in den Statistiken" onClose={onClose} className="dlg-counted" labelId="st-counted-h">
      <div className="st-counted">
        <ul className="st-counted-list">
          {list.map((tv) => {
            const t = tv.t
            const played = tv.matches.some((m) => (m.state?.visits.length ?? 0) > 0)
            const state = tv.finished ? 'beendet' : played ? 'läuft' : 'geplant'
            return (
              <li key={t.id} className={t.noStats ? 'st-counted-row is-off' : 'st-counted-row'}>
                <span className="st-counted-text">
                  <strong className="ellipsis">{t.name}</strong>
                  <span>
                    {dateDe(t.date)} · {state}
                    {t.noStats ? ' · Testturnier' : ''}
                  </span>
                </span>
                {canEdit ? (
                  <Switch label={`${t.name} zählt für die Statistik`} checked={!t.noStats} onChange={(on) => busy === null && toggle(t, on)} />
                ) : (
                  <span className="st-counted-state">{t.noStats ? 'zählt nicht' : 'zählt'}</span>
                )}
              </li>
            )
          })}
        </ul>
        {error && <p className="error">{error}</p>}
        {!canEdit && <p className="st-best-note">Ändern können nur angemeldete Organisatoren.</p>}
      </div>
    </Dialog>
  )
}

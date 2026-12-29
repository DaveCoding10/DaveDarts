import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { koRoundName, participantMap, type TournamentView } from '../../domain/tournament'
import type { ID } from '../../domain/types'
import { RECORD_KINDS, recordValue, recordWhen, statsLine, type HallCard } from '../../lib/allstats'
import { pairName, sideInfo } from '../../lib/overview'
import { qualifyText } from '../../lib/schedule'
import { avgText, defenderNote, moveNote, tableMoves, type RecordShow, type TodayBest, type TodayKind, type TvStats } from '../../lib/tv'
import { Icon } from '../../ui/Icon'
import { LiveAvatars, LivePhoto } from './parts'

// ---------------------------------------------------------------------------
// Seitenleiste im Wechsel (Entwurf „TV1“): Tabellen, Bestwerte heute, Rekorde, Ruhmeshalle

export const PAGE_MS = 20000

type PageKey = 'tables' | 'today' | 'records' | 'hall'

interface Page {
  key: PageKey
  label: string
}

const year = (iso: string | null | undefined) => (iso ? iso.slice(0, 4) : '')

function sidePages(tv: TournamentView, stats: TvStats | null, ko: boolean): Page[] {
  const pages: Page[] = [{ key: 'tables', label: ko ? 'K.-o.-Runde' : tv.t.groups.length > 1 ? 'Tabellen' : 'Tabelle' }]
  if (!stats) return pages
  if (stats.today.length) pages.push({ key: 'today', label: 'Bestwerte heute' })
  // Im allerersten Turnier wären die Rekorde dieselben Zahlen wie „Bestwerte heute“
  if (stats.before.tournaments > 0 && RECORD_KINDS.some((k) => stats.all.records[k].entries.length)) pages.push({ key: 'records', label: 'Rekorde' })
  if (stats.all.hall.length) pages.push({ key: 'hall', label: 'Ruhmeshalle' })
  return pages
}

/** Wechselt alle 20 Sekunden die Seite; ein Klick auf eine Seite springt dorthin. */
function useRotation(keys: PageKey[]) {
  const [state, setState] = useState<{ key: PageKey; n: number }>({ key: 'tables', n: 0 })
  const keysRef = useRef(keys)
  useEffect(() => {
    keysRef.current = keys
  })
  const many = keys.length > 1
  useEffect(() => {
    if (!many) return
    const timer = setTimeout(() => {
      setState((s) => {
        const list = keysRef.current
        const i = list.indexOf(s.key)
        return { key: list[(i + 1) % list.length], n: s.n + 1 }
      })
    }, PAGE_MS)
    return () => clearTimeout(timer)
  }, [state, many])
  const key = keys.includes(state.key) ? state.key : keys[0]
  return { key, n: state.n, go: (k: PageKey) => setState((s) => ({ key: k, n: s.n + 1 })) }
}

export function SidePages({ tv, stats, ko, tables }: { tv: TournamentView; stats: TvStats | null; ko: boolean; tables: ReactNode }) {
  const pages = sidePages(tv, stats, ko)
  const { key, n, go } = useRotation(pages.map((p) => p.key))
  if (pages.length < 2 || !stats) return <>{tables}</>
  const i = pages.findIndex((p) => p.key === key)
  const next = pages[(i + 1) % pages.length]
  return (
    <div className="lvs">
      <div className="lvs-strip">
        <ol className="lvs-pages" aria-label="Seiten im Wechsel">
          {pages.map((p, j) => (
            <li key={p.key}>
              <button type="button" className={j === i ? 'lvs-seg is-on' : j < i ? 'lvs-seg is-past' : 'lvs-seg'} aria-current={j === i ? 'true' : undefined} onClick={() => go(p.key)}>
                <span className="lvs-label">{p.label}</span>
                <span className="lvs-bar">{j === i && <span key={n} className="lvs-fill" style={{ animationDuration: `${PAGE_MS}ms` }} />}</span>
              </button>
            </li>
          ))}
        </ol>
        <span className="lvs-every">alle {PAGE_MS / 1000} s</span>
      </div>
      <div key={key} className="lvs-page">
        {key === 'tables' && tables}
        {key === 'today' && <TodayPage rows={stats.today} />}
        {key === 'records' && <RecordsPage stats={stats} tid={tv.t.id} />}
        {key === 'hall' && <HallPage hall={stats.all.hall} since={stats.all.since} open={!tv.finished} />}
      </div>
      <div className="lvs-foot">
        <span className="lvs-source">{key === 'tables' ? '' : statsLine(stats.all)}</span>
        <span className="lvs-next">
          Als Nächstes: {next.label}
          <Icon name="chev" strokeWidth={2.4} />
        </span>
      </div>
    </div>
  )
}

function Head({ title, note }: { title: string; note?: string }) {
  return (
    <div className="lvt-head">
      <h2 className="lv-tagline">{title}</h2>
      {note && <span className="lvt-note">{note}</span>}
    </div>
  )
}

function RecordChip({ children = 'Rekord' }: { children?: ReactNode }) {
  return <span className="lv-rec-chip">{children}</span>
}

// ---------------------------------------------------------------------------
// Bestwerte heute

function TodayPage({ rows }: { rows: TodayBest[] }) {
  return (
    <>
      <Head title="Bestwerte heute" note="im Vergleich zum Rekord aller Zeiten" />
      <ol className="lvd-list">
        {rows.map((r) => (
          // Hervorheben nur, wenn wirklich ein alter Rekord fällt (nicht beim allerersten Turnier)
          <li key={r.kind} className={r.beaten && r.record ? 'lvd is-beaten' : 'lvd'}>
            <div className="lvd-top">
              <LiveAvatars players={r.players.length ? r.players : [r.who]} size={50} />
              <span className="lvd-text">
                <span className="lvd-title">
                  {r.title}
                  {r.beaten && r.record && <RecordChip>Neuer Rekord</RecordChip>}
                </span>
                <span className="lvd-who">{r.who}</span>
                <span className="lvd-where">{r.where}</span>
              </span>
              <span className="lvd-value">{r.value}</span>
              {r.record && (
                <>
                  <span className="lvd-line" aria-hidden="true" />
                  <span className="lvd-rec">
                    <small>{r.beaten ? 'Bisher' : r.record.label}</small>
                    <strong>{r.record.value}</strong>
                    <span>{r.record.who}</span>
                  </span>
                </>
              )}
            </div>
            <div className="lvd-meter">
              <span className="lvd-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.frac * 100)} aria-label={`${r.title}: ${r.rest}`}>
                <span className="lvd-fill" style={{ width: `${r.frac * 100}%` }} />
              </span>
              <span className="lvd-rest">{r.rest}</span>
            </div>
          </li>
        ))}
      </ol>
    </>
  )
}

// ---------------------------------------------------------------------------
// Rekorde aller Zeiten

function RecordsPage({ stats, tid }: { stats: TvStats; tid: ID }) {
  const boards = RECORD_KINDS.map((k) => stats.all.records[k]).filter((b) => b.entries.length)
  return (
    <>
      <Head title="Rekorde aller Zeiten" note="Die ganze Bestenliste steht auf der Statistikseite" />
      <ol className="lvr-list">
        {boards.map((b) => {
          const e = b.entries[0]
          const today = (b.kind === 'finish' || b.kind === 'matchAvg' || b.kind === 'leg' || b.kind === 'streak') && e.moment?.tid === tid
          return (
            <li key={b.kind} className={today ? 'lvr is-today' : 'lvr'}>
              <LiveAvatars players={e.who.players} size={46} />
              <span className="lvd-text">
                <span className="lvd-title">
                  {b.title}
                  {today && <RecordChip>Heute</RecordChip>}
                </span>
                <span className="lvd-who">{e.who.name}</span>
                <span className="lvd-where">{recordWhen(b)}</span>
              </span>
              <span className="lvr-value">{recordValue(b.kind, e.value)}</span>
            </li>
          )
        })}
      </ol>
    </>
  )
}

// ---------------------------------------------------------------------------
// Ruhmeshalle

function HallTile({ card, flag, gold = false, small = false }: { card: HallCard; flag?: string; gold?: boolean; small?: boolean }) {
  // Das Jahr steht schon groß daneben
  const short = card.name.replace(/\s*\d{4}\s*$/, '')
  return (
    <li className={`lvw${gold ? ' is-gold' : ''}${small ? ' is-small' : ''}`}>
      <span className="lvw-top">
        <span className="lvw-year">{year(card.date)}</span>
        {!small && <span className="lvw-name">{short}</span>}
        {flag && small && <RecordChip>{flag}</RecordChip>}
      </span>
      <span className="lvw-photos" style={{ '--n': card.champions.length } as CSSProperties}>
        {card.champions.map((p, i) => (
          <LivePhoto key={i} name={p} />
        ))}
      </span>
      <span className="lvw-who">{card.champions.join(' & ')}</span>
      <span className="lvw-final">{small ? short : card.final}</span>
      {flag && !small && <span className="lvw-flag">{flag}</span>}
    </li>
  )
}

function HallPage({ hall, since, open }: { hall: HallCard[]; since: string | null; open: boolean }) {
  const cards = hall.slice(0, 6)
  const cols = Math.min(3, cards.length)
  const rows = Math.ceil(cards.length / cols)
  const n = hall.length
  return (
    <>
      <Head title="Ruhmeshalle" note={`${n === 1 ? '1 Turniersieg' : `${n} Turniersiege`}${since && n > 1 ? ` seit ${year(since)}` : ''}`} />
      <ol className="lvw-grid" style={{ '--cols': cols, '--rows': rows } as CSSProperties}>
        {cards.map((c, i) => (
          <HallTile key={c.tid} card={c} flag={open && i === 0 ? 'Titelverteidiger' : undefined} gold={open && i === 0} />
        ))}
      </ol>
    </>
  )
}

// ---------------------------------------------------------------------------
// Vor dem Start

function TeamName({ name, players }: { name: string; players: string[] }) {
  if (players.length !== 2) return <span className="lvx-name">{name}</span>
  return (
    <span className="lvx-name is-two">
      <span>{players[0]} &amp;</span>
      <span>{players[1]}</span>
    </span>
  )
}

function Defender({ tv, card }: { tv: TournamentView; card: HallCard }) {
  const note = defenderNote(tv, card.champions)
  const [lead, ...rest] = note.split(': ')
  return (
    <section className="lvx-panel lvx-def" aria-label="Titelverteidiger">
      <div className="lvx-def-photos">
        {card.champions.map((p, i) => (
          <LivePhoto key={i} name={p} active />
        ))}
      </div>
      <div className="lvx-def-text">
        <h2 className="lv-tagline">Titelverteidiger</h2>
        <span className="lvx-def-name">{card.champions.join(' & ')}</span>
        <span className="lvx-def-sub">
          {card.name} · {card.final}
        </span>
        {note && (
          <span className="lvx-def-note">
            <Icon name="swap" />
            <span>
              {rest.length ? (
                <>
                  <strong>{lead}:</strong> {rest.join(': ')}
                </>
              ) : (
                note
              )}
            </span>
          </span>
        )}
      </div>
    </section>
  )
}

function Calls({ tv }: { tv: TournamentView }) {
  const slots = tv.boards.slots.filter((s) => s.next || s.live)
  const onBoard = new Set(slots.map((s) => (s.next ?? s.live)!.plan.id))
  const after = tv.boards.queue.filter((m) => !onBoard.has(m.plan.id)).slice(0, 2)
  const one = slots.length > 3
  return (
    <section className={`lvx-panel lvx-calls${one ? ' is-one' : ''}`} aria-label="Die ersten Spiele">
      <Head title={slots.length === 1 ? 'Das erste Spiel' : 'Die ersten Spiele'} note={slots.length ? 'Bitte an die Boards' : undefined} />
      {slots.map((s) => {
        const m = (s.next ?? s.live)!
        const sides = [sideInfo(tv.t, m.a), sideInfo(tv.t, m.b)]
        return (
          <div key={s.board} className="lvx-call">
            <span className="lvx-board">
              <small>Board</small>
              {s.board}
            </span>
            <span className="lvx-pair">
              {sides.map((x, k) => (
                <span key={k} className="lvx-team-wrap">
                  {k === 1 && (
                    <span className="lvx-vs">
                      <span />
                      gegen
                      <span />
                    </span>
                  )}
                  <span className="lvx-team">
                    <LiveAvatars players={x.players.length ? x.players : [x.name]} size={one ? 30 : 44} />
                    <span className="lvx-team-name">{x.name}</span>
                  </span>
                </span>
              ))}
            </span>
          </div>
        )
      })}
      {after.length > 0 && (
        <p className="lvx-after">
          <small>Danach</small>
          {after.map((m) => pairName(tv, m)).join(' · ')}
        </p>
      )}
    </section>
  )
}

function Field({ tv }: { tv: TournamentView }) {
  const t = tv.t
  const parts = participantMap(t)
  const names = Object.fromEntries(t.players.map((p) => [p.id, p.name]))
  const team = t.mode === 'team'
  const sections =
    t.settings.format === 'groups' && t.groups.length > 1
      ? t.groups.map((g) => ({ id: g.id, title: g.name, ids: g.participantIds }))
      : [{ id: 'all', title: team ? 'Die Teams' : 'Die Spieler', ids: t.participants.map((p) => p.id) }]
  const single = sections.length === 1
  const n = sections[0].ids.length
  const cols = single ? (n <= 8 ? 2 : n <= 18 ? 3 : 4) : Math.min(4, sections.length)
  const rows = single ? Math.ceil(n / cols) : Math.max(...sections.map((s) => s.ids.length))
  const size = rows > 7 ? ' is-tiny' : rows > 4 ? ' is-small' : ''
  return (
    <div className={`lvx-field${single ? ' is-single' : ''}${size}`} style={{ '--cols': single ? 1 : cols, '--in': single ? cols : 1 } as CSSProperties}>
      {sections.map((s) => (
        <div key={s.id} className="lvx-group">
          <h2 className="lv-tagline">{s.title}</h2>
          <ol className="lvx-list">
            {s.ids.map((id) => {
              const ps = (parts[id]?.playerIds ?? []).map((pid) => names[pid] ?? '?')
              return (
                <li key={id} className="lvx-entry">
                  <span className="lvx-photos">
                    {ps.map((p, i) => (
                      <LivePhoto key={i} name={p} />
                    ))}
                  </span>
                  <TeamName name={parts[id]?.name ?? '?'} players={ps} />
                </li>
              )
            })}
          </ol>
        </div>
      ))}
    </div>
  )
}

function flowSteps(tv: TournamentView): { name: string; text: string }[] {
  const t = tv.t
  const count = (stage: string) => t.plan.filter((p) => p.stage === stage).length
  const final = { name: 'Finale', text: 'danach die Siegerehrung' }
  if (t.settings.format === 'league') return [{ name: 'Liga', text: `jeder gegen jeden · ${count('league')} Spiele` }, { name: 'Siegerehrung', text: 'der Tabellenerste gewinnt' }]
  if (t.settings.format === 'groups') {
    return [{ name: 'Gruppenphase', text: `jeder gegen jeden · ${count('group')} Spiele` }, { name: 'K.-o.-Runde', text: qualifyText(tv) }, final]
  }
  const first = t.plan.filter((p) => p.stage === 'ko' && p.round === 0).length
  if (first <= 1) return [final]
  const n = t.participants.length
  return [{ name: koRoundName(first), text: `${n} ${t.mode === 'team' ? 'Teams' : 'Spieler'}` }, final]
}

const FLOW_LABELS = ['Zuerst', 'Danach', 'Zum Schluss']

function Flow({ tv }: { tv: TournamentView }) {
  const steps = flowSteps(tv)
  return (
    <div className="lvx-flow">
      <Head title="So läuft der Abend" />
      <ol className="lvx-steps">
        {steps.map((s, i) => (
          <li key={s.name} className={i === 0 ? 'lvx-step is-first' : 'lvx-step'}>
            <small>{steps.length === 1 ? 'Heute' : i === steps.length - 1 ? FLOW_LABELS[2] : FLOW_LABELS[i]}</small>
            <strong>{s.name}</strong>
            <span>{s.text}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function ToBeat({ stats }: { stats: TvStats }) {
  const b = stats.before
  const boards = (['finish', 'matchAvg', 'leg'] as const).map((k) => b.records[k]).filter((x) => x.entries.length)
  if (!boards.length) return null
  const n = b.tournaments
  return (
    <div className="lvx-beat">
      <Head title="Diese Rekorde gilt es zu knacken" note={`aus ${n === 1 ? '1 Turnier' : `${n} Turnieren`}${b.since && n > 1 ? ` seit ${year(b.since)}` : ''}`} />
      <ol className="lvx-recs">
        {boards.map((x) => (
          <li key={x.kind} className="lvx-rec">
            <LiveAvatars players={x.entries[0].who.players} size={40} />
            <span className="lvd-text">
              <span className="lvd-title">{x.title}</span>
              <span className="lvx-rec-line">
                <strong>{recordValue(x.kind, x.entries[0].value)}</strong>
                <span>{x.entries[0].who.name}</span>
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function PreStart({ tv, stats }: { tv: TournamentView; stats: TvStats | null }) {
  const defender = stats?.before.hall[0]
  return (
    <>
      <div className={defender ? 'lvx-left' : 'lvx-left is-solo'}>
        {defender && <Defender tv={tv} card={defender} />}
        <Calls tv={tv} />
      </div>
      <section className="lvx-panel lvx-right" aria-label="Teilnehmer und Ablauf">
        <Field tv={tv} />
        <Flow tv={tv} />
        {stats && <ToBeat stats={stats} />}
      </section>
    </>
  )
}

// ---------------------------------------------------------------------------
// Siegerehrung: Ruhmeshalle, Bestwerte des Abends, Ewige Tabelle

/** Kurze Überschriften, damit fünf Kacheln nebeneinander passen */
const TILE_LABEL: Record<TodayKind, string> = { finish: 'Finish', score: 'Aufnahme', matchAvg: 'Spiel-Ø', leg: 'Bestes Leg', t180: '180er' }

export function WinnerSide({ tv, stats }: { tv: TournamentView; stats: TvStats }) {
  const hall = stats.all.hall.slice(0, 5)
  const mine = hall.findIndex((h) => h.tid === tv.t.id)
  const champions = mine >= 0 ? hall[mine].champions : []
  const moves = tableMoves(stats)
  const n = stats.all.tournaments
  const since = year(stats.all.since)
  return (
    <div className="lvz">
      {hall.length > 0 && (
        <section className="lvx-panel lvz-sec" aria-label="Ruhmeshalle">
          <Head title={mine >= 0 ? 'Neu in der Ruhmeshalle' : 'Ruhmeshalle'} note={`${n} Turniere${since && n > 1 ? ` seit ${since}` : ''}`} />
          <ol className="lvz-hall" style={{ '--n': hall.length } as CSSProperties}>
            {hall.map((c) => (
              <HallTile key={c.tid} card={c} small flag={c.tid === tv.t.id ? 'Neu' : undefined} gold={c.tid === tv.t.id} />
            ))}
          </ol>
        </section>
      )}
      {stats.today.length > 0 && (
        <section className="lvx-panel lvz-sec" aria-label="Bestwerte des Abends">
          <Head title="Bestwerte des Abends" />
          <ol className="lvz-tiles">
            {stats.today.map((r) => (
              <li key={r.kind} className={r.beaten && r.record ? 'lvz-tile is-rec' : 'lvz-tile'}>
                <span className="lvz-tile-head">
                  <small title={r.title}>{TILE_LABEL[r.kind]}</small>
                  {r.beaten && r.record && <RecordChip />}
                </span>
                <strong className="lvz-tile-value">{r.value}</strong>
                <span className="lvz-tile-who">{r.who}</span>
                <span className="lvz-tile-note">{r.beaten && r.record ? r.rest : r.record ? `Rekord ${r.record.value}` : r.where}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {moves.length > 0 && (
        <section className="lvx-panel lvz-sec is-grow" aria-label="Ewige Tabelle">
          <Head title="Ewige Tabelle" note={moveNote(moves, champions) || `nach Ø · ab ${stats.all.minGames} Spielen`} />
          <ol className="lvz-table">
            {moves.map((m) => {
              const champ = champions.includes(m.row.who.name)
              return (
                <li key={m.row.who.key} className={champ ? 'lvz-row is-champ' : 'lvz-row'}>
                  <span className={m.rank <= 3 ? 'lvz-rank is-top' : 'lvz-rank'}>{m.rank}</span>
                  <LiveAvatars players={m.row.who.players} size={30} />
                  <span className="lvz-name">
                    {m.row.who.name}
                    {m.row.titles > 0 && (
                      <span className="lvz-titles" aria-label={`${m.row.titles} Titel`}>
                        <Icon name="trophy" />
                        {m.row.titles > 1 && m.row.titles}
                      </span>
                    )}
                  </span>
                  <span className={`lvz-move${(m.move ?? 0) > 0 ? ' is-up' : ''}`}>
                    {m.move === null ? (
                      'neu'
                    ) : m.move > 0 ? (
                      <>
                        <Icon name="up" strokeWidth={2.6} />
                        {m.move}
                      </>
                    ) : m.move < 0 ? (
                      <>
                        <Icon name="downArrow" strokeWidth={2.6} />
                        {-m.move}
                      </>
                    ) : (
                      '–'
                    )}
                  </span>
                  <span className="lvz-avg">{avgText(m.row)}</span>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Neuer Rekord: große Einblendung

export const RECORD_SHOW_MS = 10000

export function RecordCard({ rec }: { rec: RecordShow }) {
  const [left, setLeft] = useState(RECORD_SHOW_MS / 1000)
  useEffect(() => {
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [])
  const [num, ...unit] = rec.value.split(' ')
  return (
    <div className="lvn" role="status">
      <section className="lvn-card">
        <div className="lvn-head">
          <span className="lvn-flag">
            <Icon name="star" strokeWidth={2.4} />
            Neuer Rekord
          </span>
          <span className="lvn-kind">{rec.title}</span>
        </div>
        <div className="lvn-body">
          <div className={rec.players.length > 1 ? 'lvn-photos is-two' : 'lvn-photos'}>
            {(rec.players.length ? rec.players : [rec.who]).map((p, i) => (
              <LivePhoto key={i} name={p} active />
            ))}
          </div>
          <div className="lvn-main">
            <span className={`lvn-value is-${rec.kind}`}>
              {num}
              {unit.length > 0 && <small>{unit.join(' ')}</small>}
            </span>
            {rec.route && <span className="lvn-route">{rec.route}</span>}
            <span className="lvn-where">{rec.where}</span>
            {rec.before && (
              <span className="lvn-before">
                <LiveAvatars players={rec.before.players} size={44} />
                <span>
                  <small>Bisher</small>
                  <span>
                    <s>{rec.before.value}</s> · {rec.before.who}
                    {rec.before.when ? ` · ${rec.before.when}` : ''}
                  </span>
                </span>
              </span>
            )}
          </div>
        </div>
        <div className="lvn-foot">
          <span>Steht ab jetzt in den Rekorden auf der Statistikseite</span>
          <span className="lvn-back">
            zurück zum Live-Bild in {left} s
            <span className="lvn-bar">
              <span style={{ animationDuration: `${RECORD_SHOW_MS}ms` }} />
            </span>
          </span>
        </div>
      </section>
    </div>
  )
}

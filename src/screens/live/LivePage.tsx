import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { BoardSlot } from '../../domain/boards'
import { participantMap, tournamentStats, type ResolvedMatch, type TournamentView } from '../../domain/tournament'
import type { ID, Side } from '../../domain/types'
import { dateDe, fmt2, todayIso } from '../../lib/format'
import { eventMs, inKoPhase, koBlocks, lastOnBoard, newEvents, resultLine, snapshot, trimQueue, type LiveEvent, type Snapshot } from '../../lib/live'
import { visitsLeft } from '../../domain/match'
import { finishLabels, sideAverage } from '../../lib/matchInput'
import { liveMatch, pairName, sideInfo, summarize, upNext, type SideInfo } from '../../lib/overview'
import { recordTiles } from '../../lib/records'
import { buildRoster } from '../../lib/players'
import { matchResult, matchTag, qualifyMark, slotName } from '../../lib/schedule'
import { useLiveSound, type LiveSound } from '../../lib/liveSound'
import { toneFor } from '../../lib/tones'
import { buildTvStats, hasStarted, titleNote, type TvStats } from '../../lib/tv'
import { useWakeLock } from '../../lib/wakeLock'
import { useAllTournamentViews, usePlayers, useTournaments, useTournamentView } from '../../store/StoreContext'
import { Icon } from '../../ui/Icon'
import { LiveAvatars, LivePhoto } from './parts'
import { PreStart, SidePages, WinnerSide } from './TvSide'
import './live.css'
import { SyncBadge } from '../../ui/SyncBadge'

/**
 * Live-Übersicht für den Fernseher (Entwurf „B1 · Paarung“): links die Boards mit
 * Fotos und Spielstand, rechts die Tabellen bzw. die K.O.-Runde. Während gespielt
 * wird, stehen Turnier, Fortschritt und Uhr klein oben in der Seitenleiste (Entwurf
 * „H1“), damit die Fotos größer werden; vorher, am Ende und im Hochformat oben über
 * allem. Die Seite passt sich jedem Bildschirm an.
 */
export function LivePage() {
  const { id = '' } = useParams()
  const { tv } = useTournamentView(id)
  // Der Fernseher soll nicht in den Ruhezustand gehen
  useWakeLock(true)
  if (tv === undefined) return <div className="lv-wait">Lade Turnier …</div>
  if (tv === null)
    return (
      <div className="lv-wait">
        <p>Dieses Turnier gibt es nicht (mehr).</p>
        <Link to="/" className="btn btn-outline">
          <Icon name="back" />
          Zur Turnierübersicht
        </Link>
      </div>
    )
  return <LiveScreen tv={tv} />
}

function layoutClass(boards: number): string {
  if (boards <= 1) return 'lv-one'
  if (boards === 2) return 'lv-two'
  if (boards <= 4) return 'lv-four'
  if (boards <= 6) return 'lv-six'
  return 'lv-eight'
}

/** Bestwerte, Spieler von heute, Ruhmeshalle (null, solange sie laden) */
function useTvStats(tv: TournamentView): TvStats | null {
  const views = useAllTournamentViews()
  const tournaments = useTournaments()
  const { players } = usePlayers()
  const roster = useMemo(() => buildRoster(players ?? [], tournaments ?? []), [players, tournaments])
  return useMemo(() => (views ? buildTvStats(views, roster, tv, todayIso()) : null), [views, roster, tv])
}

function LiveScreen({ tv }: { tv: TournamentView }) {
  const t = tv.t
  const o = summarize(tv, todayIso())
  const clock = useClock()
  const awake = useAwake()
  const stats = useTvStats(tv)
  const event = useLiveEvents(tv)
  // Töne nur hier, auf dem Gerät mit der Live-Übersicht – zusammen mit der Einblendung
  const sound = useLiveSound()
  const { play } = sound
  useEffect(() => {
    const kind = event && toneFor(event)
    if (kind) play(kind)
  }, [event, play])
  const n = tv.boards.count
  const liveCount = tv.boards.slots.filter((s) => s.live).length
  const after = upNext(tv)
  const ko = inKoPhase(tv)
  const pre = !tv.finished && !hasStarted(tv)
  const boardsText = n === 1 ? (liveCount ? 'Board live' : 'Board frei') : liveCount === n ? `${n} Boards live` : `${liveCount} von ${n} Boards live`
  const groups = t.settings.format === 'groups' && t.groups.length > 1 ? ` in ${t.groups.length} Gruppen` : ''
  const sub = pre ? [o.modeLabel, dateDe(t.date, true), o.sizeLabel + groups] : [o.modeLabel, dateDe(t.date, true), o.phase]
  const info = pre
    ? `${o.total} Spiele · ${n === 1 ? '1 Board' : `${n} Boards`}`
    : `${o.done} von ${o.total} Spielen${tv.finished ? '' : ` · ${boardsText}`}`
  const tables = ko ? <KoSide tv={tv} /> : <Tables tv={tv} />
  const playing = !pre && !tv.finished
  const soundChip = sound.supported && sound.on && !sound.ready && (
    <button type="button" className="lv-sound" onClick={sound.enable} data-sound>
      <Icon name="mute" />
      Ton einschalten
    </button>
  )

  return (
    <div className={`lv ${layoutClass(n)}${tv.finished ? ' is-done' : ''}${pre ? ' is-pre' : ''}${playing ? ' is-playing' : ''}${awake ? '' : ' is-idle'}`}>
      <header className="lv-head">
        <div className="lv-head-left">
          <span className={liveCount ? 'lv-tag is-live' : 'lv-tag'}>{tv.finished ? 'Ende' : pre ? 'Gleich' : 'Live'}</span>
          <div className="lv-titles">
            <h1 className="lv-title">{t.name}</h1>
            <p className="lv-sub">{sub.join(' · ')}</p>
          </div>
        </div>
        <div className="lv-head-right">
          {soundChip}
          <SyncBadge />
          <div className="lv-brand">
            <span className="lv-brand-name">DaveDarts</span>
            <span>{info}</span>
          </div>
          <span className="lv-clock" aria-label={`Uhrzeit ${clock}`}>
            {clock}
          </span>
        </div>
      </header>

      <main className="lv-body">
        {pre ? (
          <PreStart tv={tv} stats={stats} />
        ) : tv.finished ? (
          <>
            <ChampionStage tv={tv} stats={stats} />
            <aside className="lv-side">{stats && stats.counted && stats.before.tournaments > 0 ? <WinnerSide tv={tv} stats={stats} /> : <FinalSide tv={tv} />}</aside>
          </>
        ) : (
          <>
            <section className="lv-boards" aria-label="Boards">
              {tv.boards.slots.map((slot) => (
                <LiveBoard key={slot.board} tv={tv} slot={slot} after={after[slot.board]} />
              ))}
            </section>
            <aside className="lv-side">
              {/* Kopfzeile klein in der Seitenleiste; im Hochformat bleibt sie oben (CSS) */}
              <header className="lv-head is-compact">
                <div className="lv-head-row">
                  <span className={liveCount ? 'lv-tag is-live' : 'lv-tag'}>Live</span>
                  <h1 className="lv-title">{t.name}</h1>
                  <span className="lv-clock" aria-label={`Uhrzeit ${clock}`}>
                    {clock}
                  </span>
                </div>
                <div className="lv-head-row">
                  <p className="lv-sub">{[o.phase, `${o.done} von ${o.total} Spielen`].join(' · ')}</p>
                  {soundChip}
                  <SyncBadge />
                </div>
              </header>
              <SidePages tv={tv} stats={stats} ko={ko} tables={tables} />
            </aside>
          </>
        )}
      </main>

      <Controls id={t.id} sound={sound} />
      {event && <Banner key={event.id} event={event} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Boards

function LiveHalf({
  side,
  info,
  live,
  on,
  thrower,
  legs,
  sets,
  rest,
}: {
  side: Side
  info: SideInfo
  live: boolean
  on: boolean
  thrower: number | null
  legs: number
  sets: number | null
  rest: number
}) {
  const players = info.players.length ? info.players : [info.name]
  const label = live ? `${info.name}: ${sets !== null ? `${sets} Sätze, ` : ''}${legs} Legs, Rest ${rest}${on ? ', am Wurf' : ''}` : info.name
  return (
    <div className={`lvh lvh-${side}${on ? ' is-on' : ''}`} role="group" aria-label={label}>
      <div className="lvh-photos" style={{ '--n': players.length } as CSSProperties}>
        {players.map((p, i) => (
          <LivePhoto key={i} name={p} active={on && thrower === i} />
        ))}
      </div>
      {live ? (
        <div className="lvh-score" aria-hidden="true">
          {sets !== null && <span className="lvh-sets">{sets}</span>}
          <span className="lvh-legs">{legs}</span>
          {/* key: bei jeder neuen Aufnahme kurz aufleuchten */}
          <span key={rest} className="lvh-rest">
            {rest}
          </span>
        </div>
      ) : (
        <div className="lvh-team">{info.name}</div>
      )}
    </div>
  )
}

function bestOfText(tv: TournamentView): string {
  const m = tv.t.settings.match
  return m.bestOfSets > 1 ? `Best of ${m.bestOfSets} Sätze` : `Best of ${m.bestOfLegs}`
}

function LiveBoard({ tv, slot, after }: { tv: TournamentView; slot: BoardSlot; after?: ResolvedMatch }) {
  const m = slot.live ?? slot.next
  const last = lastOnBoard(tv, slot.board)

  if (!m) {
    return (
      <section className="lvb is-free" aria-label={`Board ${slot.board}: frei`}>
        <div className="lvb-head">
          <span className="lvb-title">
            Board {slot.board} <span>· frei</span>
          </span>
        </div>
        <div className="lvb-empty">
          <Icon name="target" />
          <p>Gerade ist hier kein Spiel bereit.</p>
        </div>
        {last && (
          <div className="lvb-foot">
            <span>
              <span className="lvb-muted">Zuletzt</span> {resultLine(tv, last)}
            </span>
          </div>
        )}
      </section>
    )
  }

  const live = !!slot.live
  const info = liveMatch(tv, m)
  const v = m.view
  const sides: [SideInfo, SideInfo] = live ? info.sides : [sideInfo(tv.t, m.a), sideInfo(tv.t, m.b)]
  const settings = tv.t.settings.match
  const turn = live ? info.turn : null

  let route: string[] | null = null
  let thrower = ''
  if (v && turn !== null) {
    route = finishLabels(v.remaining[turn], settings.outMode, v.opened[turn])
    const s = sides[turn]
    thrower = (info.thrower !== null ? s.players[info.thrower] : undefined) ?? s.name
  }
  const avg = v ? ([sideAverage(v, 0), sideAverage(v, 1)] as const) : null
  // Darts-Limit: kurz vor Schluss die übrigen Aufnahmen zeigen, am Limit den Bull-Wurf
  const left = v && live ? visitsLeft(v) : null
  const limitNote = v?.needsBull ? 'Darts-Limit · jetzt wird ausgebullt' : left && turn !== null && left[turn] <= 3 ? `noch ${left[turn]} ${left[turn] === 1 ? 'Aufnahme' : 'Aufnahmen'} bis zum Limit` : ''

  return (
    <section className={live ? 'lvb is-live' : 'lvb is-next'} aria-label={`Board ${slot.board}: ${live ? info.label : 'als Nächstes'}`}>
      <div className="lvb-head">
        <span className="lvb-title">
          Board {slot.board} <span>· {info.label}</span>
        </span>
        <span className="lvb-meta">{live ? [settings.startScore, bestOfText(tv), info.leg].filter(Boolean).join(' · ') : 'Als Nächstes'}</span>
      </div>
      <div className="lvb-pair">
        {([0, 1] as const).map((s) => (
          <LiveHalf
            key={s}
            side={s}
            info={sides[s]}
            live={live}
            on={turn === s}
            thrower={info.thrower}
            legs={info.legs[s]}
            sets={live && v?.withSets ? v.setsWon[s] : null}
            rest={info.rest[s]}
          />
        ))}
        {!live && (
          <span className="lvb-vs" aria-hidden="true">
            VS
          </span>
        )}
      </div>
      <div className="lvb-foot">
        {live && avg ? (
          <>
            <span className="lvb-avg">
              <span className="lvb-muted">Ø</span> <span className={turn === 0 ? 'is-on' : undefined}>{avg[0] ? fmt2(avg[0]) : '–'}</span>
              <span className="lvb-muted"> : </span>
              <span className={turn === 1 ? 'is-on' : undefined}>{avg[1] ? fmt2(avg[1]) : '–'}</span>
            </span>
            {limitNote ? (
              <span className="lvb-route">
                <span className="lvb-gold">{limitNote}</span>
              </span>
            ) : route ? (
              <span className="lvb-route">
                <span className="lvb-muted">Checkout {thrower}</span> <span className="lvb-gold">{route.join(' · ')}</span>
              </span>
            ) : after ? (
              <span className="lvb-after">
                <span className="lvb-muted">Danach</span> {pairName(tv, after)}
              </span>
            ) : null}
          </>
        ) : (
          <>
            <span className="lvb-muted">Wartet auf den Start</span>
            {last && (
              <span className="lvb-after">
                <span className="lvb-muted">Zuletzt</span> {resultLine(tv, last)}
              </span>
            )}
          </>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Tabellen und K.O.-Runde

function tableNote(tv: TournamentView, groupId: ID): { text: string; live: boolean } | null {
  const ms = tv.matches.filter((m) => m.plan.groupId === groupId)
  const live = ms.filter((m) => m.status === 'live')
  if (live.length) {
    const boards = live.map((m) => tv.boards.boardOf[m.plan.id]).filter(Boolean)
    return { text: boards.length ? `live auf Board ${boards.join(' und ')}` : 'live', live: true }
  }
  if (tv.groupComplete[groupId]) return { text: 'abgeschlossen', live: false }
  const ready = ms.filter((m) => m.status === 'ready')
  const next = ready.find((m) => tv.boards.boardOf[m.plan.id]) ?? tv.boards.queue.find((m) => m.plan.groupId === groupId) ?? ready[0]
  return next ? { text: `Als Nächstes: ${pairName(tv, next)}`, live: false } : null
}

function LiveTable({ tv, groupId, title }: { tv: TournamentView; groupId: ID; title: string }) {
  const rows = tv.standings[groupId] ?? []
  const parts = participantMap(tv.t)
  const names = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
  const inLive = new Set(tv.matches.filter((m) => m.status === 'live').flatMap((m) => [m.a, m.b]))
  const isQ = qualifyMark(tv)
  const note = tableNote(tv, groupId)
  return (
    <section className="lvt" aria-label={title}>
      <div className="lvt-head">
        <h2 className="lv-tagline">{title}</h2>
        {note && <span className={note.live ? 'lvt-note is-live' : 'lvt-note'}>{note.text}</span>}
      </div>
      <table className="lvt-table">
        <thead>
          <tr>
            <th scope="col" className="c-rank">
              Pl.
            </th>
            <th scope="col" className="c-name">
              {tv.t.mode === 'team' ? 'Team' : 'Spieler'}
            </th>
            <th scope="col">Sp.</th>
            <th scope="col" className="c-sn">
              S
            </th>
            <th scope="col" className="c-sn">
              N
            </th>
            <th scope="col">Legs</th>
            <th scope="col" className="c-pts">
              Pkt.
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const p = parts[r.participantId]
            return (
              <tr key={r.participantId} className={isQ(i, r.participantId) ? 'is-q' : undefined}>
                <td className="c-rank">{i + 1}</td>
                <th scope="row" className="c-name">
                  <span className="lvt-team">
                    <LiveAvatars players={(p?.playerIds ?? []).map((id) => names[id] ?? '')} />
                    <span className="lvt-name">{p?.name ?? '?'}</span>
                    {inLive.has(r.participantId) && <span className="lv-chip">Live</span>}
                  </span>
                </th>
                <td>{r.played}</td>
                <td className="c-sn">{r.won}</td>
                <td className="c-sn">{r.lost}</td>
                <td>
                  {r.legsFor}:{r.legsAgainst}
                </td>
                <td className="c-pts">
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

/** Zählt jede Größenänderung des Fensters */
function useResizeCount(): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    const on = () => setN((x) => x + 1)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return n
}

const FITS = ['', ' is-compact', ' is-compact is-tight', ' is-cols']

function Tables({ tv }: { tv: TournamentView }) {
  const groups = tv.t.groups
  const league = tv.t.settings.format === 'league'
  // Viele Gruppen: erst enger, dann zwei Spalten – damit alles auf den Bildschirm passt
  const lines = groups.reduce((n, g) => n + g.participantIds.length + 2, 0)
  const base = groups.length > 1 && lines > 26 ? 3 : lines > 20 ? 1 : 0
  const most = groups.length > 1 ? 3 : 2
  // Reicht der Platz trotzdem nicht (z. B. neben der Seitenleiste), nachmessen und eine Stufe enger
  const ref = useRef<HTMLDivElement>(null)
  const key = `${lines}:${groups.length}:${useResizeCount()}`
  const [more, setMore] = useState({ key: '', n: 0 })
  const level = Math.min(most, base + (more.key === key ? more.n : 0))
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || level >= most) return
    const box = el.parentElement
    const over = el.scrollHeight > el.clientHeight + 1 || (!!box && box.scrollHeight > box.clientHeight + 1)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (over) setMore({ key, n: level - base + 1 })
  }, [tv, key, level, base, most])
  return (
    <div ref={ref} className={`lv-tables${FITS[level]}`}>
      {groups.map((g) => (
        <LiveTable key={g.id} tv={tv} groupId={g.id} title={league ? 'Tabelle' : g.name} />
      ))}
    </div>
  )
}

function KoRow({ tv, m }: { tv: TournamentView; m: ResolvedMatch }) {
  const res = matchResult(m)
  const board = tv.boards.boardOf[m.plan.id]
  const names = (id: ID | null | undefined) => (id ? sideInfo(tv.t, id).players : [])
  let mid: string
  if (m.status === 'live' || m.status === 'done') mid = res ? `${res[0]}:${res[1]}` : 'vs'
  else if (m.status === 'bye') mid = '–'
  else mid = board ? `Board ${board}` : 'vs'
  const side = (id: ID | null | undefined, src: ResolvedMatch['plan']['a'], cls: string) => {
    const win = m.status === 'done' && !!id && m.winner === id
    const lose = m.status === 'done' && !!id && m.winner !== id
    return (
      <span className={`lvk-side ${cls}${win ? ' is-win' : ''}${lose ? ' is-out' : ''}${id ? '' : ' is-open'}`}>
        {id && <LiveAvatars players={names(id)} />}
        <span className="lvt-name">{slotName(tv, id, src)}</span>
      </span>
    )
  }
  return (
    <li className={`lvk-m is-${m.status}`}>
      <span className="lvk-tag">{matchTag(tv, m)}</span>
      {side(m.a, m.plan.a, 'lvk-a')}
      <span className="lvk-mid">
        {m.status === 'live' && <span className="lv-dot" aria-label="live" />}
        {mid}
      </span>
      {side(m.b, m.plan.b, 'lvk-b')}
    </li>
  )
}

function KoSide({ tv }: { tv: TournamentView }) {
  const blocks = koBlocks(tv)
  return (
    <div className="lv-ko">
      {blocks.map((b) => {
        const live = b.matches.filter((m) => m.status === 'live')
        const boards = live.map((m) => tv.boards.boardOf[m.plan.id]).filter(Boolean)
        const allDone = b.matches.every((m) => m.status === 'done' || m.status === 'bye')
        const note = live.length ? (boards.length ? `live auf Board ${boards.join(' und ')}` : 'live') : b.current ? 'ist dran' : allDone ? 'beendet' : ''
        return (
          <section key={b.key} className={b.current ? 'lvk is-current' : 'lvk'} aria-label={b.title}>
            <div className="lvt-head">
              <h2 className="lv-tagline">{b.title}</h2>
              {note && <span className={live.length ? 'lvt-note is-live' : 'lvt-note'}>{note}</span>}
            </div>
            <ol className="lvk-list">
              {b.matches.map((m) => (
                <KoRow key={m.plan.id} tv={tv} m={m} />
              ))}
            </ol>
          </section>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Turnierende

function ChampionStage({ tv, stats }: { tv: TournamentView; stats: TvStats | null }) {
  const champ = tv.champion ? sideInfo(tv.t, tv.champion) : null
  const note = champ && stats ? titleNote(stats, champ.players.length ? champ.players : [champ.name]) : ''
  const final = tv.matches.filter((m) => m.plan.stage === 'ko').sort((a, b) => b.plan.round - a.plan.round)[0]
  const row = tv.champion ? (tv.standings.liga ?? []).find((r) => r.participantId === tv.champion) : undefined
  let sub = ''
  if (final?.status === 'done') sub = `Finale · ${resultLine(tv, final)}`
  else if (row) sub = `${row.points} Punkte · Legs ${row.legsFor}:${row.legsAgainst}`
  return (
    <section className="lv-champ" aria-label="Turniersieger">
      <p className="lv-champ-label">
        <Icon name="trophy" />
        {champ ? `Turniersieger ${tv.t.date.slice(0, 4)}` : 'Turnier beendet'}
      </p>
      {champ ? (
        <>
          <div className="lv-champ-photos" style={{ '--n': Math.max(1, champ.players.length) } as CSSProperties}>
            {(champ.players.length ? champ.players : [champ.name]).map((p, i) => (
              <LivePhoto key={i} name={p} active />
            ))}
          </div>
          <h2 className="lv-champ-name">{champ.name}</h2>
          {sub && <p className="lv-champ-sub">{sub}</p>}
          {note && (
            <p className="lv-champ-note">
              <Icon name="star" strokeWidth={2.2} />
              {note}
            </p>
          )}
        </>
      ) : (
        <h2 className="lv-champ-name">Alle Spiele sind gespielt</h2>
      )}
    </section>
  )
}

function FinalSide({ tv }: { tv: TournamentView }) {
  const names = Object.fromEntries(tv.t.players.map((p) => [p.id, p.name]))
  const parts = participantMap(tv.t)
  const places = tv.placements.slice(0, 8)
  // Sechs Kacheln: ohne First 9 und 100+, damit die höchste Aufnahme Platz hat
  const tiles = recordTiles(tournamentStats(tv, 'player'))
    .filter((x) => x.label !== 'Bester First-9-Average' && x.label !== 'Meiste 100+ Aufnahmen')
    .slice(0, 6)
  return (
    <div className="lv-final">
      {places.length > 0 && (
        <section className="lvt" aria-label="Endstand">
          <div className="lvt-head">
            <h2 className="lv-tagline">Endstand</h2>
          </div>
          <ol className="lvf-list">
            {places.map((p) => (
              <li key={p.participantId} className={p.rank === 1 ? 'lvf-row is-first' : 'lvf-row'}>
                <span className="lvf-rank">{p.rank}.</span>
                <LiveAvatars players={(parts[p.participantId]?.playerIds ?? []).map((id) => names[id] ?? '')} />
                <span className="lvt-name">{parts[p.participantId]?.name ?? '?'}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {tiles.length > 0 && (
        <section className="lvt" aria-label="Bestwerte">
          <div className="lvt-head">
            <h2 className="lv-tagline">Bestwerte</h2>
          </div>
          <div className="lvf-tiles">
            {tiles.map((x) => (
              <div key={x.label} className="lvf-tile">
                <small>{x.label}</small>
                <strong>{x.value}</strong>
                <span>{x.who}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Einblendungen, Uhr, Steuerung

function Banner({ event }: { event: LiveEvent }) {
  return (
    <div className={`lv-banner is-${event.kind}`} role="status">
      {event.big && <span className="lv-banner-big">{event.big}</span>}
      <span className="lv-banner-text">
        <strong>{event.title}</strong>
        <span>{event.sub}</span>
      </span>
    </div>
  )
}

/** Zeigt neue 180er, 100+, Checkouts und Spielenden nacheinander an. */
function useLiveEvents(tv: TournamentView): LiveEvent | null {
  const seen = useRef<Snapshot | null>(null)
  const [queue, setQueue] = useState<LiveEvent[]>([])
  useEffect(() => {
    const before = seen.current
    seen.current = snapshot(tv)
    if (!before) return
    const events = newEvents(before, tv)
    if (!events.length) return
    // nach dem Rendern einreihen; staut es sich, fallen zuerst ältere 100+ und kleine Checkouts weg
    setTimeout(() => setQueue((q) => trimQueue([...q, ...events.filter((e) => !q.some((x) => x.id === e.id))])))
  }, [tv])
  const current = queue[0] ?? null
  const waiting = queue.length - 1
  useEffect(() => {
    if (!current) return
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), eventMs(current, waiting))
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])
  return current
}

function useClock(): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000)
    return () => clearInterval(timer)
  }, [])
  return now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}

/** Knöpfe und Mauszeiger nur zeigen, solange sich jemand bewegt */
function useAwake(ms = 3500): boolean {
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let timer = setTimeout(() => setAwake(false), ms + 1500)
    const wake = () => {
      setAwake(true)
      clearTimeout(timer)
      timer = setTimeout(() => setAwake(false), ms)
    }
    const kinds = ['pointermove', 'pointerdown', 'keydown'] as const
    kinds.forEach((k) => window.addEventListener(k, wake))
    return () => {
      clearTimeout(timer)
      kinds.forEach((k) => window.removeEventListener(k, wake))
    }
  }, [ms])
  return awake
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else document.documentElement.requestFullscreen?.().catch(() => {})
}

function Controls({ id, sound }: { id: ID; sound: LiveSound }) {
  const [full, setFull] = useState(() => !!document.fullscreenElement)
  const canFull = !!document.fullscreenEnabled
  const { toggle } = sound
  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement)
    // Taste F schaltet den Vollbildmodus um, T den Ton (praktisch am Laptop am Fernseher)
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'f' || e.key === 'F') toggleFullscreen()
      if (e.key === 't' || e.key === 'T') toggle()
    }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [toggle])
  return (
    <nav className="lv-controls" aria-label="Steuerung">
      <Link to={`/turnier/${id}`} className="btn btn-outline btn-medium">
        <Icon name="back" />
        Zum Turnier
      </Link>
      {sound.supported && (
        <button type="button" className="btn btn-outline btn-medium" onClick={sound.toggle} aria-pressed={sound.on} title="Töne bei Aufnahmen ab 100 und Checkouts (Taste T)" data-sound>
          <Icon name={sound.on ? 'sound' : 'mute'} />
          {sound.on ? 'Ton an' : 'Ton aus'}
        </button>
      )}
      {canFull && (
        <button type="button" className="btn btn-outline btn-medium" onClick={toggleFullscreen}>
          <Icon name={full ? 'close' : 'expand'} />
          {full ? (
            'Vollbild beenden'
          ) : (
            <>
              Vollbild<span className="lv-key"> (F)</span>
            </>
          )}
        </button>
      )}
    </nav>
  )
}

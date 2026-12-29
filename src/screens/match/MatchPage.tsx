import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Dart } from '../../domain/darts'
import { replay } from '../../domain/match'
import { participantMap, throwOrder } from '../../domain/tournament'
import type { ID, MatchState, Participant, Side, Visit } from '../../domain/types'
import { OUT_LABEL } from '../../lib/format'
import { matchTitle } from '../../lib/matchInput'
import { useWakeLock } from '../../lib/wakeLock'
import { useAuth, useStore, useTournamentView } from '../../store/StoreContext'
import { Icon } from '../../ui/Icon'
import { EndScreen } from './EndScreen'
import { InputArea, LegHistory } from './InputArea'
import { Scoreboard } from './Scoreboard'
import { StartScreen } from './StartScreen'
import './match.css'
import { SyncBadge } from '../../ui/SyncBadge'

export interface Toast {
  text: string
  tone: 'info' | 'good' | 'bad'
  at: number
}

export function MatchPage() {
  const { id = '', mid = '' } = useParams()
  // key: beim Wechsel zum nächsten Spiel alle Eingaben zurücksetzen
  return <MatchScreen key={`${id}/${mid}`} id={id} mid={mid} />
}

function MatchScreen({ id, mid }: { id: string; mid: string }) {
  const { tv } = useTournamentView(id)
  const store = useStore()
  const { canEdit } = useAuth()
  const [pending, setPending] = useState<Dart[]>([])
  const [toast, setToast] = useState<Toast | null>(null)
  const notify = useCallback((text: string, tone: Toast['tone'] = 'info') => setToast({ text, tone, at: Date.now() }), [])
  const m = tv?.byId[mid]

  // Eigene Eingaben sofort anzeigen, ohne auf den Speicher zu warten (bei Firebase dauert
  // das einen Moment). Sobald der Speicher den Stand bestätigt hat, gilt wieder der
  // gespeicherte Stand – so sehen alle Geräte dasselbe.
  const [local, setLocal] = useState<MatchState | null>(null)
  const remote = m?.state
  const confirmed = !!local && !!remote && remote.updatedAt >= local.updatedAt
  if (confirmed) setLocal(null)
  const state: MatchState = useMemo(
    () => (local && !confirmed ? local : (remote ?? { id: mid, tid: id, startSide: null, visits: [], updatedAt: 0 })),
    [local, confirmed, remote, mid, id],
  )

  const parts = useMemo(() => {
    if (!tv || !m || !m.a || !m.b) return null
    const map = participantMap(tv.t)
    const a = map[m.a]
    const b = map[m.b]
    return a && b ? ([a, b] as [Participant, Participant]) : null
  }, [tv, m])
  const orders = useMemo<[ID[], ID[]]>(
    () => [throwOrder(parts?.[0].playerIds ?? [], state.order?.[0]), throwOrder(parts?.[1].playerIds ?? [], state.order?.[1])],
    [parts, state.order],
  )
  const settings = tv?.t.settings.match
  const localView = useMemo(() => {
    if (!settings || !local || confirmed) return null
    return replay(settings, state.startSide ?? null, state.visits ?? [], orders)
  }, [settings, local, confirmed, state, orders])

  // Am Board soll das iPad mitten im Spiel nicht in den Ruhezustand gehen
  useWakeLock(m?.status === 'live' || m?.status === 'ready')

  const names = useMemo(() => Object.fromEntries((tv?.t.players ?? []).map((p) => [p.id, p.name])) as Record<ID, string>, [tv])

  if (tv === undefined) return <div className="page-loading">Lade Spiel …</div>
  if (!tv || !m)
    return (
      <Frame back={tv ? `/turnier/${tv.t.id}` : '/'} title="Spiel nicht gefunden">
        <p className="mnote">Dieses Spiel gibt es nicht (mehr).</p>
      </Frame>
    )

  const back = `/turnier/${tv.t.id}`
  const title = matchTitle(tv.t, m)
  const board = state.board && state.board <= tv.boards.count ? state.board : (tv.boards.boardOf[mid] ?? null)
  const boardLabel = tv.boards.count > 1 && board ? `Board ${board}` : null

  if (m.status === 'waiting' || m.status === 'bye' || !m.view || !parts) {
    return (
      <Frame back={back} title={title} board={boardLabel}>
        <p className="mnote">{m.status === 'bye' ? 'Freilos – der Teilnehmer ist direkt weiter.' : 'Die Teilnehmer stehen noch nicht fest.'}</p>
      </Frame>
    )
  }

  const view = localView ?? m.view
  const s = tv.t.settings.match
  const rules = `${s.startScore}${s.inMode === 'double' ? ' · Double In' : ''} · ${OUT_LABEL[s.outMode]} · ${s.bestOfSets > 1 ? `Best of ${s.bestOfSets} Sätze` : `Best of ${s.bestOfLegs}`}${s.maxDarts ? ` · max. ${s.maxDarts} Darts` : ''}`
  const leg = view.finished ? 'Endstand' : !view.current ? '' : view.withSets ? `Satz ${view.current.set + 1} · Leg ${view.current.legInSet + 1}` : `Leg ${view.current.index + 1}`

  const write = (next: Omit<MatchState, 'updatedAt'>) => {
    // Zeitstempel immer größer als der letzte, damit die Reihenfolge eindeutig bleibt
    const doc: MatchState = { ...next, updatedAt: Math.max(Date.now(), state.updatedAt + 1) }
    setLocal(doc)
    store.saveMatch(doc).catch((e: unknown) => {
      console.error('Spiel speichern:', e)
      notify('Speichern hat nicht geklappt – bitte Verbindung prüfen.', 'bad')
    })
  }
  const saveVisits = (visits: Visit[]) => write({ ...state, visits })

  const start = (side: Side, chosenBoard: number, order: [ID[], ID[]]) => {
    const planned = tv.boards.boardOf[mid]
    write({ ...state, startSide: side, board: chosenBoard, order: { 0: order[0], 1: order[1] } })
    // Anderes Board gewählt: das dort eingeplante Spiel tauscht den Platz
    const other = tv.boards.slots[chosenBoard - 1]?.next
    if (chosenBoard !== planned && other && other.plan.id !== mid)
      store.setMatchBoards(tv.t.id, [{ matchId: other.plan.id, board: planned ?? null }]).catch(() => notify('Board konnte nicht getauscht werden.', 'bad'))
  }

  const live = view.started && !view.finished

  return (
    <Frame back={back} title={title} board={boardLabel} rules={rules} leg={leg} live={live}>
      {!view.started ? (
        <StartScreen tv={tv} mid={mid} parts={parts} names={names} board={board} canEdit={canEdit} onStart={start} />
      ) : view.finished ? (
        <EndScreen
          tv={tv}
          m={m}
          view={view}
          parts={parts}
          names={names}
          board={board ?? 1}
          canEdit={canEdit}
          onReopen={() => {
            saveVisits(state.visits.slice(0, -1))
            // Das für dieses Board schon aufgerufene Spiel wieder freigeben
            const following = tv.boards.slots[(board ?? 1) - 1]?.next
            if (following && !following.view?.started) store.setMatchBoards(tv.t.id, [{ matchId: following.plan.id, board: null }]).catch(() => {})
            notify('Letzte Aufnahme zurückgenommen – das Spiel läuft wieder.')
          }}
        />
      ) : (
        <div className="mlive">
          <Scoreboard tv={tv} view={view} parts={parts} names={names} pending={pending} />
          {canEdit ? (
            <InputArea
              tv={tv}
              view={view}
              state={state}
              parts={parts}
              orders={orders}
              names={names}
              pending={pending}
              setPending={setPending}
              saveVisits={saveVisits}
              resetStart={() => write({ ...state, startSide: null })}
              notify={notify}
            />
          ) : (
            <div className="mbody mbody-viewer">
              <LegHistory view={view} parts={parts} names={names} startScore={s.startScore} />
              <p className="mnote">Du schaust live zu. Punkte eintragen kann nur, wer als Veranstalter angemeldet ist.</p>
            </div>
          )}
        </div>
      )}
      <ToastLine toast={toast} />
    </Frame>
  )
}

/** Rahmen des Spielbildschirms: eigene Kopfzeile statt des Hauptmenüs */
function Frame({
  back,
  title,
  board = null,
  rules,
  leg,
  live = false,
  children,
}: {
  back: string
  title: string
  board?: string | null
  rules?: string
  leg?: string
  live?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="match">
      <header className="mhead">
        <div className="mhead-left">
          <Link to={back} className="mback">
            <Icon name="back" size={16} strokeWidth={2.5} />
            Turnier
          </Link>
          <span className="mhead-sep" aria-hidden="true" />
          <h1 className="mtitle">
            {board && <span className="mtitle-board">{board} · </span>}
            {title}
          </h1>
        </div>
        <div className="mhead-right">
          <SyncBadge long />
          {rules && <span className="mrules">{rules}</span>}
          {leg && <span className="mleg">{leg}</span>}
          {live && (
            <span className="pill pill-live">
              <span className="pill-dot" />
              Live
            </span>
          )}
        </div>
      </header>
      <main className="mmain">{children}</main>
    </div>
  )
}

/** Kurze Meldung unten, z. B. „Überworfen“ – verschwindet von selbst */
function ToastLine({ toast }: { toast: Toast | null }) {
  const [hidden, setHidden] = useState<number | null>(null)
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setHidden(toast.at), toast.tone === 'bad' ? 6000 : 3200)
    return () => window.clearTimeout(timer)
  }, [toast])
  const shown = toast && hidden !== toast.at ? toast : null
  return (
    <div className="mtoast-wrap" role="status" aria-live="polite">
      {shown && (
        <p key={shown.at} className={`mtoast is-${shown.tone}`}>
          {shown.text}
        </p>
      )}
    </div>
  )
}

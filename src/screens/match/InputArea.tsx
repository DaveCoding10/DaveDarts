import { useEffect, useRef, useState } from 'react'
import { dartLabel, dartValue, type Dart } from '../../domain/darts'
import { replay, scoreDarts, visitsOf, type MatchView } from '../../domain/match'
import type { TournamentView } from '../../domain/tournament'
import type { ID, InputMode, MatchState, Participant, Side, Visit } from '../../domain/types'
import { checkoutVisit, dartsTotal, doublesVisit, enterScore, finishLabels, QUICK, type VisitData } from '../../lib/matchInput'
import { Photo } from '../../ui/BoardCard'
import { Segmented } from '../../ui/controls'
import { Icon } from '../../ui/Icon'
import { Dartboard } from './Dartboard'
import type { Toast } from './MatchPage'

/** Rückfrage zur gerade eingetippten Aufnahme; `at` = Anzahl Aufnahmen beim Eintippen */
type Prompt =
  | { kind: 'checkout'; at: number; thrown: number; minDarts: number; askDoubles: boolean }
  | { kind: 'doubles'; at: number; thrown: number; bust: boolean }

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
const SPECIAL: [Dart, string][] = [
  ['S25', '25'],
  ['D25', 'Bull'],
  ['M', 'Daneben'],
]

export function InputArea({
  tv,
  view,
  state,
  parts,
  orders,
  names,
  pending,
  setPending,
  saveVisits,
  resetStart,
  notify,
}: {
  tv: TournamentView
  view: MatchView
  state: MatchState
  parts: [Participant, Participant]
  orders: [ID[], ID[]]
  names: Record<ID, string>
  pending: Dart[]
  setPending: (d: Dart[]) => void
  saveVisits: (visits: Visit[]) => void
  resetStart: () => void
  notify: (text: string, tone?: Toast['tone']) => void
}) {
  const s = tv.t.settings.match
  const [mode, setMode] = useState<InputMode>(tv.t.settings.inputMode)
  const [input, setInput] = useState('')
  const [open, setPrompt] = useState<Prompt | null>(null)
  // Eine Rückfrage gilt nur für den Stand, bei dem sie gestellt wurde – hat sich inzwischen
  // etwas geändert (z. B. auf einem anderen Gerät), verfällt sie
  const at = state.visits.length
  const prompt = open && open.at === at ? open : null
  const turn = (view.turn ?? 0) as Side
  const rem = view.remaining[turn]
  const playerId = view.currentPlayer ?? orders[turn][0] ?? parts[turn].playerIds[0]
  const thrower = names[playerId] ?? parts[turn].name
  const team = parts[turn].playerIds.length > 1
  const notOpened = s.inMode === 'double' && !view.opened[turn]
  // Darts-Limit: die wievielte Aufnahme dieser Seite im Leg
  const nthVisit = view.current ? visitsOf(view.current, turn) + 1 : 1
  const visitLabel = view.maxVisits ? `Aufnahme ${nthVisit} von ${view.maxVisits}` : 'Aufnahme'
  const nearLimit = !!view.maxVisits && view.maxVisits - nthVisit < 3

  const commit = (data: VisitData) => {
    // Sicherheitsnetz: was den Rest unter 0 (bzw. auf 1 oder 0 ohne Checkout) bringt, ist überworfen
    let v = data
    const left = rem - v.pts
    if (!v.c && v.pts > 0 && (left <= 0 || (left === 1 && s.outMode !== 'straight'))) v = { ...v, pts: 0, b: true }
    const visit: Visit = { s: turn, p: playerId, ...v }
    const visits = [...state.visits, visit]
    const after = replay(s, state.startSide, visits, orders)
    // Das laufende Leg ist das letzte in view.legs – hat es danach einen Sieger ohne Checkout, war es das Limit
    const endedLeg = after.legs[view.legs.length - 1]
    const limitWinner = !visit.c && endedLeg?.limit && endedLeg.winner !== null ? endedLeg.winner : null
    if (visit.c) {
      if (after.finished) notify(`${parts[turn].name} ${team ? 'gewinnen' : 'gewinnt'} das Spiel!`, 'good')
      else if (after.setsWon[turn] > view.setsWon[turn]) notify(`${parts[turn].name} ${team ? 'holen' : 'holt'} den Satz!`, 'good')
      else notify(team ? `${thrower} checkt ${visit.pts} – Leg für ${parts[turn].name}` : `${thrower} checkt ${visit.pts} und holt das Leg`, 'good')
    } else if (after.needsBull) notify('Darts-Limit erreicht – gleicher Rest: Bull-Wurf!', 'info')
    else if (limitWinner !== null) {
      const name = parts[limitWinner].name
      const plural = parts[limitWinner].playerIds.length > 1
      if (after.finished) notify(`Darts-Limit – weniger Rest: ${name} ${plural ? 'gewinnen' : 'gewinnt'} das Spiel!`, 'good')
      else if (after.setsWon[limitWinner] > view.setsWon[limitWinner]) notify(`Darts-Limit – weniger Rest: ${name} ${plural ? 'holen' : 'holt'} den Satz!`, 'good')
      else notify(`Darts-Limit erreicht – Leg für ${name} (weniger Rest)`, 'good')
    } else if (visit.b) notify(`Überworfen – ${thrower} bleibt auf ${rem}`, 'bad')
    else if (visit.pts === 180) notify('One hundred and eighty!', 'good')
    setInput('')
    setPrompt(null)
    setPending([])
    saveVisits(visits)
  }

  const submit = (thrown: number) => {
    const e = enterScore(rem, thrown, s.outMode)
    if (e.kind === 'error') {
      notify(e.error, 'bad')
      setInput('')
      return
    }
    if (e.kind === 'commit') commit(e.visit)
    else setPrompt({ ...e, at })
  }

  const press = (digit: string) => setInput((cur) => (cur.length >= 3 || (cur === '' && digit === '0') ? cur : cur + digit))
  const ok = () => {
    if (!input) notify('Erst die Punkte eintippen – oder „Kein Score“.')
    else submit(Number(input))
  }

  const throwDart = (d: Dart) => {
    const darts = [...pending, d]
    const res = scoreDarts(rem, darts, view.opened[turn], s.inMode, s.outMode)
    if (res.complete) {
      const used = darts.slice(0, res.used)
      commit({ pts: res.pts, th: dartsTotal(used), d: res.used, dd: res.dd, b: res.bust || undefined, c: res.checkout || undefined, ds: used })
    } else setPending(darts)
  }

  const undo = () => {
    setPrompt(null)
    if (mode === 'darts' && pending.length) return setPending(pending.slice(0, -1))
    if (input) return setInput('')
    if (!state.visits.length) {
      resetStart()
      notify('Zurück zu „Wer beginnt?“')
      return
    }
    saveVisits(state.visits.slice(0, -1))
    notify('Letzte Aufnahme zurückgenommen')
  }

  const switchMode = (m: InputMode) => {
    setMode(m)
    setPending([])
    setInput('')
  }

  // Tastatur am Laptop: Ziffern, Enter, Rücktaste
  useEffect(() => {
    if (mode !== 'visit' || prompt || view.needsBull) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') setInput((c) => c.slice(0, -1))
      else if (e.key === 'Enter' && el?.tagName !== 'BUTTON') {
        e.preventDefault()
        ok()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Anzeige: was nach der eingetippten Aufnahme übrig bliebe
  const typed = input ? Number(input) : null
  const after = typed === null ? rem : rem - typed
  const bust = typed !== null && (after < 0 || (after === 1 && s.outMode !== 'straight'))
  const afterText = bust ? 'Bust' : after === 0 ? 'Check!' : String(after)
  const route = !bust && after > 0 ? finishLabels(after, s.outMode, typed === null ? !notOpened : true) : null

  // Einzeldarts: Stand der laufenden Aufnahme
  const tally = scoreDarts(rem, pending, view.opened[turn], s.inMode, s.outMode)
  const dartsRoute = finishLabels(tally.rem, s.outMode, tally.opened, 3 - pending.length)

  if (view.needsBull) {
    const pickBull = (side: Side) => {
      const visit: Visit = { s: side, p: orders[side][0] ?? parts[side].playerIds[0], pts: 0, th: 0, d: 0, dd: 0, bull: true }
      const visits = [...state.visits, visit]
      const after = replay(s, state.startSide, visits, orders)
      const plural = parts[side].playerIds.length > 1
      notify(after.finished ? `${parts[side].name} ${plural ? 'gewinnen' : 'gewinnt'} das Spiel!` : `Bull-Wurf: Leg für ${parts[side].name}`, 'good')
      saveVisits(visits)
    }
    return (
      <div className="mbody">
        <LegHistory view={view} parts={parts} names={names} startScore={s.startScore} />
        <section className="mbull" aria-labelledby="bull-title">
          <p className="meyebrow">Darts-Limit erreicht · {s.maxDarts} Darts pro Seite</p>
          <h2 id="bull-title" className="mdialog-title">
            Gleicher Rest – Bull-Wurf
          </h2>
          <p className="mdialog-text">
            Beide stehen auf {view.remaining[0]}. Jede Seite wirft einen Dart aufs Bull – wer näher dran ist, gewinnt das Leg. Wer hat gewonnen?
          </p>
          <div className="mbull-opts">
            {([0, 1] as Side[]).map((side) => (
              <button key={side} type="button" className="mbull-opt" onClick={() => pickBull(side)}>
                <small>Bull gewonnen</small>
                {parts[side].name}
              </button>
            ))}
          </div>
          <div className="mbull-foot">
            <button type="button" className="btn btn-outline mfoot-btn" onClick={undo}>
              <Icon name="undo" size={18} />
              Letzte Aufnahme zurück
            </button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="mbody">
      <LegHistory view={view} parts={parts} names={names} startScore={s.startScore} />

      {mode === 'visit' ? (
        <section className="mcenter" aria-label="Eingabe">
          <div className="mdisplay">
            <div className="mdisplay-main">
              <span className="mdisplay-who">
                <small className={nearLimit ? 'is-near' : undefined}>{visitLabel}</small>
                {thrower}
              </span>
              <output className={input ? 'mdisplay-val' : 'mdisplay-val is-empty'} aria-label="Eingetippte Punkte">
                {input || '0'}
              </output>
            </div>
            <div className="mdisplay-side">
              <small>{typed === null ? 'Rest' : 'Rest danach'}</small>
              <strong className={bust ? 'is-bust' : undefined}>{afterText}</strong>
              {notOpened ? <span className="mdisplay-hint">Double In: Punkte erst ab dem Doppel</span> : route && <span className="mdisplay-hint">{route.join(' · ')}</span>}
            </div>
          </div>
          <div className="mkeys" role="group" aria-label="Ziffern">
            {DIGITS.map((d) => (
              <button key={d} type="button" className="mkey" onClick={() => press(d)}>
                {d}
              </button>
            ))}
            <button type="button" className="mkey mkey-del" aria-label="Letzte Ziffer löschen" onClick={() => setInput((c) => c.slice(0, -1))}>
              <Icon name="backspace" size={28} />
            </button>
            <button type="button" className="mkey" onClick={() => press('0')}>
              0
            </button>
            <button type="button" className="mkey mkey-ok" aria-label="Aufnahme eintragen" onClick={ok}>
              <Icon name="check" size={26} strokeWidth={3} />
              OK
            </button>
          </div>
        </section>
      ) : (
        <section className="mcenter mcenter-board" aria-label="Dartscheibe">
          <Dartboard hits={pending} onDart={throwDart} />
        </section>
      )}

      <section className="mside" aria-label={mode === 'visit' ? 'Schnellwahl' : 'Einzeldarts'}>
        <div className="mside-head">
          <h2 className="msmall">{mode === 'visit' ? 'Schnellwahl' : `${view.maxVisits ? `${visitLabel} · ` : 'Aufnahme von '}${thrower}`}</h2>
          <Segmented
            size="small"
            label="Art der Eingabe"
            value={mode}
            onChange={switchMode}
            options={[
              { value: 'visit', label: 'Aufnahme' },
              { value: 'darts', label: 'Einzeldarts' },
            ]}
          />
        </div>
        {mode === 'visit' ? (
          <div className="mquick">
            {QUICK.map((q) => (
              <button key={q} type="button" className="mkey mkey-quick" onClick={() => submit(q)}>
                {q}
              </button>
            ))}
          </div>
        ) : (
          <div className="mdarts">
            <div className="mslots" aria-live="polite">
              {[0, 1, 2].map((i) => (
                <span key={i} className={!pending[i] ? 'mslot is-empty' : i === pending.length - 1 ? 'mslot is-last' : 'mslot'}>
                  <strong>{pending[i] ? dartLabel(pending[i]) : '?'}</strong>
                  <small>{pending[i] ? `${dartValue(pending[i])} Punkte` : `Dart ${i + 1}`}</small>
                </span>
              ))}
            </div>
            <div className="mtally">
              <span>
                <small>Bisher</small>
                <strong>{dartsTotal(pending)}</strong>
              </span>
              <span className="is-now">
                <small>Noch</small>
                <strong>
                  {tally.rem}
                  {dartsRoute && <em>{dartsRoute.join(' · ')}</em>}
                </strong>
              </span>
            </div>
            <div className="mquick mquick-3">
              {SPECIAL.map(([d, label]) => (
                <button key={d} type="button" className="mkey mkey-quick" onClick={() => throwDart(d)}>
                  {label}
                </button>
              ))}
            </div>
            <p className="mside-note">Tippe auf das Feld, das getroffen wurde. Doppel- und Dreifachring sind breiter als auf der echten Scheibe.</p>
          </div>
        )}
        <div className="mside-foot">
          <button type="button" className="btn btn-outline mfoot-btn" onClick={undo}>
            <Icon name="undo" size={18} />
            {mode === 'darts' && pending.length ? 'Dart zurück' : 'Rückgängig'}
          </button>
          {mode === 'visit' && (
            <button type="button" className="btn btn-outline mfoot-btn" onClick={() => submit(0)}>
              Kein Score
            </button>
          )}
        </div>
      </section>

      {prompt?.kind === 'checkout' && (
        <CheckoutDialog
          key={prompt.at}
          prompt={prompt}
          playerName={thrower}
          sideName={parts[turn].name}
          outcome={outcomeText(view, state, orders, turn, playerId, prompt.thrown, parts, tv)}
          route={finishLabels(prompt.thrown, s.outMode)}
          onCancel={() => setPrompt(null)}
          onConfirm={(darts, dd) => commit(checkoutVisit(prompt.thrown, darts, dd))}
        />
      )}
      {prompt?.kind === 'doubles' && (
        <DoublesDialog
          key={prompt.at}
          prompt={prompt}
          playerName={thrower}
          rem={rem}
          onCancel={() => setPrompt(null)}
          onPick={(dd) => commit(doublesVisit(prompt.thrown, prompt.bust, dd))}
        />
      )}
    </div>
  )
}

/** Was der Checkout bedeutet, z. B. „Anna & Ben gewinnen Leg 3 – und damit das Spiel 2:1.“ */
function outcomeText(
  view: MatchView,
  state: MatchState,
  orders: [ID[], ID[]],
  turn: Side,
  playerId: ID,
  thrown: number,
  parts: [Participant, Participant],
  tv: TournamentView,
): { text: string; endsMatch: boolean } {
  const s = tv.t.settings.match
  const after = replay(s, state.startSide, [...state.visits, { s: turn, p: playerId, pts: thrown, th: thrown, d: 3, dd: 1, c: true }], orders)
  const who = parts[turn].name
  const plural = parts[turn].playerIds.length > 1
  const win = plural ? 'gewinnen' : 'gewinnt'
  const legNo = view.current ? (view.withSets ? view.current.legInSet + 1 : view.current.index + 1) : 1
  if (after.finished) {
    const score = after.withSets ? after.setsWon : after.legsWonTotal
    return { text: `${who} ${win} Leg ${legNo} – und damit das Spiel ${Math.max(...score)}:${Math.min(...score)}.`, endsMatch: true }
  }
  if (after.setsWon[turn] > view.setsWon[turn]) return { text: `${who} ${win} Leg ${legNo} und den Satz.`, endsMatch: false }
  return { text: `${who} ${win} Leg ${legNo}.`, endsMatch: false }
}

function useDialogKeys(onCancel: () => void, onEnter?: () => void) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    // Den ersten wählbaren Knopf fokussieren, damit man auch per Tastatur weitermachen kann
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)[role="radio"], button:not(:disabled)')?.focus()
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
      else if (e.key === 'Enter' && onEnter && (e.target as HTMLElement | null)?.getAttribute('role') !== 'radio') {
        e.preventDefault()
        onEnter()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  return ref
}

function CheckoutDialog({
  prompt,
  playerName,
  sideName,
  outcome,
  route,
  onCancel,
  onConfirm,
}: {
  prompt: Extract<Prompt, { kind: 'checkout' }>
  playerName: string
  sideName: string
  outcome: { text: string; endsMatch: boolean }
  route: string[] | null
  onCancel: () => void
  onConfirm: (darts: number, dd: number) => void
}) {
  const min = prompt.minDarts
  const [darts, setDarts] = useState<number | null>(min >= 3 ? 3 : null)
  const [dd, setDd] = useState(1)
  const confirm = () => darts !== null && onConfirm(darts, prompt.askDoubles ? Math.min(dd, darts) : 0)
  const ref = useDialogKeys(onCancel, confirm)
  const ddMax = darts ?? 3

  return (
    <div className="mdialog-back">
      <section ref={ref} className="mdialog" role="dialog" aria-modal="true" aria-labelledby="co-title" aria-describedby="co-text">
        <div className="mdialog-head">
          <span className="is-on">
            <Photo name={playerName} active />
          </span>
          <div>
            <p className="meyebrow">Checkout!</p>
            <h2 id="co-title" className="mdialog-title">
              {playerName} checkt {prompt.thrown}
            </h2>
            <p id="co-text" className="mdialog-text">
              {outcome.text}
            </p>
          </div>
        </div>

        <div className="mq">
          <p className="mq-label" id="co-darts">
            Mit dem wievielten Dart?
          </p>
          <div className="mopts" role="radiogroup" aria-labelledby="co-darts">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={darts === n}
                disabled={n < min}
                className={darts === n ? 'mopt is-on' : 'mopt'}
                onClick={() => {
                  setDarts(n)
                  setDd((x) => Math.min(x, n))
                }}
              >
                {n}
              </button>
            ))}
          </div>
          {min > 1 && (
            <p className="mq-hint">
              {prompt.thrown} geht frühestens mit dem {min}. Dart{route ? ` (${route.join(' · ')})` : ''}.
            </p>
          )}
        </div>

        {prompt.askDoubles && (
          <div className="mq">
            <p className="mq-label" id="co-dd">
              Wie viele Darts davon aufs Doppel?
            </p>
            <div className="mopts" role="radiogroup" aria-labelledby="co-dd">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={dd === n}
                  disabled={n > ddMax}
                  className={dd === n ? 'mopt is-on' : 'mopt'}
                  onClick={() => setDd(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="mq-hint">Für die Doppelquote, den Treffer mitgezählt.</p>
          </div>
        )}

        <div className="mdialog-foot">
          <button type="button" className="btn btn-outline" onClick={onCancel}>
            Abbrechen
          </button>
          <button type="button" className="btn btn-primary" disabled={darts === null} onClick={confirm}>
            {outcome.endsMatch ? 'Spiel beenden' : 'Leg beenden'}
            <Icon name="check" size={20} strokeWidth={2.6} />
          </button>
        </div>
        <span className="sr-only">Leg für {sideName}</span>
      </section>
    </div>
  )
}

function DoublesDialog({
  prompt,
  playerName,
  rem,
  onCancel,
  onPick,
}: {
  prompt: Extract<Prompt, { kind: 'doubles' }>
  playerName: string
  rem: number
  onCancel: () => void
  onPick: (dd: number) => void
}) {
  const ref = useDialogKeys(onCancel)
  return (
    <div className="mdialog-back">
      <section ref={ref} className="mdialog mdialog-small" role="dialog" aria-modal="true" aria-labelledby="dd-title">
        <p className="meyebrow">{prompt.bust ? 'Überworfen' : `${prompt.thrown} bei Rest ${rem}`}</p>
        <h2 id="dd-title" className="mdialog-title">
          Wie viele Darts aufs Doppel?
        </h2>
        <p className="mdialog-text">
          {prompt.bust ? `${playerName} hat sich überworfen – für die Doppelquote bitte trotzdem angeben.` : `Für die Doppelquote von ${playerName}. Kein Versuch = 0.`}
        </p>
        <div className="mopts">
          {[0, 1, 2, 3].map((n) => (
            <button key={n} type="button" className="mopt" onClick={() => onPick(n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="mdialog-foot">
          <button type="button" className="btn btn-outline" onClick={onCancel}>
            Abbrechen
          </button>
        </div>
      </section>
    </div>
  )
}

/** Die Aufnahmen im laufenden Leg, neueste oben */
export function LegHistory({ view, parts, names, startScore }: { view: MatchView; parts: [Participant, Participant]; names: Record<ID, string>; startScore: number }) {
  const leg = view.current ?? view.legs[view.legs.length - 1]
  const rest: [number, number] = [startScore, startScore]
  const rows = (leg?.visits ?? []).map((v, i) => {
    rest[v.s] -= v.pts
    return { v, i, rest: rest[v.s] }
  })
  rows.reverse()
  const prev = !rows.length && view.legs.length > 1 ? view.legs[view.legs.length - 2] : null
  const last = prev?.visits[prev.visits.length - 1]
  return (
    <section className="mhist" aria-label="Letzte Aufnahmen">
      <div className="mhist-head">
        <h2 className="msmall">Letzte Aufnahmen</h2>
        <span>Wurf · Rest</span>
      </div>
      {rows.length ? (
        <ol className="mhist-list">
          {rows.map(({ v, i, rest: r }) => (
            <li key={i} className={`mhist-row side-${v.s}`}>
              <span className="mhist-who">{names[v.p] ?? parts[v.s].name}</span>
              <span className={v.b ? 'mhist-pts is-bust' : v.pts >= 100 ? 'mhist-pts is-high' : 'mhist-pts'}>{v.b ? 'Bust' : v.pts}</span>
              <span className="mhist-rest">{v.c ? 'Check' : r}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mhist-empty">
          {prev && last
            ? prev.limit && prev.winner !== null
              ? `Leg ${prev.index + 1} ging an ${parts[prev.winner].name} – Darts-Limit, ${prev.bull ? 'Bull-Wurf gewonnen' : 'weniger Rest'}.`
              : `Leg ${prev.index + 1} ging an ${parts[last.s].name} – ${names[last.p] ?? parts[last.s].name} hat ${last.pts} gecheckt.`
            : 'Noch keine Aufnahme in diesem Leg.'}
        </p>
      )}
    </section>
  )
}

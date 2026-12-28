import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { createTournament, nameKey } from '../../domain/tournament'
import type { ID, Player, Tournament } from '../../domain/types'
import { cleanFixed, drawPots, participantsFromDraw, potProblem } from '../../lib/draw'
import { dateDe, FORMAT_LABEL } from '../../lib/format'
import { buildRoster } from '../../lib/players'
import { useAuth, usePlayers, useStore, useTournaments } from '../../store/StoreContext'
import { Icon } from '../../ui/Icon'
import { DrawShow } from './DrawShow'
import { fitSettings, useDraft } from './draft'
import { StepBasics, StepPlayers, StepRules } from './steps'
import './new.css'

export function NewTournamentPage() {
  const { canEdit, ready } = useAuth()
  const tournaments = useTournaments()
  if (!ready || !tournaments) return <div className="page-loading">Lade …</div>
  if (!canEdit) return <Navigate to="/anmelden?weiter=/neu" replace />
  return <Wizard tournaments={tournaments} />
}

const STEP_NAMES = ['Grunddaten', 'Spieler', 'Modus & Regeln', 'Auslosung']

function Wizard({ tournaments }: { tournaments: Tournament[] }) {
  const store = useStore()
  const navigate = useNavigate()
  const [draft, update, clear] = useDraft()
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState('')

  const { players: saved } = usePlayers()
  // Spielerliste (Seite „Spieler“) plus alle aus früheren Turnieren – ohne die aus der Liste genommenen
  const known = useMemo(
    () =>
      buildRoster(saved ?? [], tournaments)
        .filter((e) => !e.hidden)
        .map((e): Player => ({ id: e.id, name: e.name, ...(e.pot ? { pot: e.pot } : {}) })),
    [saved, tournaments],
  )
  // Alle wählbaren Spieler: aus früheren Turnieren plus neu angelegte
  const pool = useMemo(() => {
    const keys = new Set(known.map((p) => nameKey(p.name)))
    return [...known, ...draft.added.filter((p) => !keys.has(nameKey(p.name)))].sort((a, b) => a.name.localeCompare(b.name, 'de'))
  }, [known, draft.added])

  const team = draft.mode === 'team'
  const twoPots = team && draft.twoPots
  const picked = pool.filter((p) => draft.picks[p.id])
  // Feste Teams werden nicht zugelost: ihre Spieler stehen in keinem Topf
  const fixed = team ? cleanFixed(draft.fixed, picked.map((p) => p.id)) : []
  const inFixed = new Set(fixed.flat())
  const free = picked.filter((p) => !inFixed.has(p.id))
  const pots: ID[][] = twoPots
    ? [free.filter((p) => draft.picks[p.id] === 1).map((p) => p.id), free.filter((p) => draft.picks[p.id] === 2).map((p) => p.id)]
    : [free.map((p) => p.id)]
  const units = team ? fixed.length + Math.ceil(free.length / 2) : picked.length
  const settings = fitSettings(draft.settings, units)

  const basicsOk = draft.name.trim() !== '' && /^\d{4}-\d{2}-\d{2}$/.test(draft.date)
  const playersProblem = potProblem(pots, draft.mode, fixed.length)
  const reachable = [true, basicsOk, basicsOk && !playersProblem, basicsOk && !playersProblem]
  const step = reachable[draft.step] ? draft.step : 0
  const go = (s: number) => reachable[s] && update({ step: s })

  const unit = team ? 'Teams' : 'Spieler'
  const summaries = [
    basicsOk ? `${draft.name.trim()} · ${dateDe(draft.date).slice(0, 6)}` : 'Name und Datum',
    picked.length
      ? (twoPots ? `Topf 1: ${pots[0].length} · Topf 2: ${pots[1].length}` : `${picked.length} ausgewählt`) + (fixed.length ? ` · ${fixed.length === 1 ? '1 festes Team' : `${fixed.length} feste Teams`}` : '')
      : 'Wer spielt mit?',
    `${FORMAT_LABEL[settings.format]} · ${settings.match.startScore}`,
    team ? (twoPots ? 'Teams aus zwei Töpfen' : 'Teams per Los') : 'Startplätze per Los',
  ]

  async function create() {
    setBusy(true)
    setSaveError('')
    try {
      const players: Player[] = picked.map((p) => (twoPots ? { id: p.id, name: p.name, pot: draft.picks[p.id] } : { id: p.id, name: p.name }))
      const participants = participantsFromDraw(draft.drawn, players, draft.mode)
      const t = createTournament({ name: draft.name, date: draft.date, mode: draft.mode, players, participants, settings, noStats: draft.noStats })
      await store.saveTournament(t)
      clear()
      navigate(`/turnier/${t.id}`)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  if (step === 3) {
    return (
      <DrawShow
        title={draft.name.trim()}
        mode={draft.mode}
        twoPots={twoPots}
        players={picked}
        pots={drawPots(pots, fixed)}
        fixed={fixed}
        settings={settings}
        drawn={draft.drawn}
        onChange={(drawn) => update({ drawn })}
        onBack={() => update({ step: 2 })}
        onCreate={create}
        busy={busy}
        error={saveError}
      />
    )
  }

  const nav = (next: string, ok: boolean) => (
    <div className="wiz-nav">
      {step > 0 && (
        <button type="button" className="btn btn-outline wiz-back" aria-label="Zurück" onClick={() => go(step - 1)}>
          <Icon name="back" size={20} strokeWidth={2.5} />
        </button>
      )}
      <button type="button" className="btn btn-primary wiz-next" disabled={!ok} onClick={() => go(step + 1)}>
        {next}
        <Icon name="chev" size={20} strokeWidth={2.5} />
      </button>
    </div>
  )

  return (
    <main className="page wiz">
      <div className="wiz-head">
        <Link to="/" className="backlink">
          <Icon name="back" size={16} strokeWidth={2.5} />
          Turniere
        </Link>
        <span className="wiz-sep" aria-hidden="true" />
        <h1 className="wiz-title">Neues Turnier</h1>
        <span className="wiz-saved">
          <Icon name="check" size={15} strokeWidth={2.5} />
          Entwurf gespeichert
          <button
            type="button"
            className="wiz-discard"
            onClick={() => {
              if (confirm('Entwurf verwerfen und von vorn anfangen?')) clear()
            }}
          >
            Verwerfen
          </button>
        </span>
      </div>

      <ol className="wiz-steps" aria-label="Schritte">
        {STEP_NAMES.map((name, i) => (
          <li key={name} className={i === step ? 'wiz-step is-current' : i < step ? 'wiz-step is-done' : 'wiz-step'}>
            <button type="button" disabled={!reachable[i] || i === step} onClick={() => go(i)} aria-current={i === step ? 'step' : undefined}>
              <span className="wiz-mark">{i < step ? <Icon name="check" size={15} strokeWidth={3} /> : i + 1}</span>
              <span className="wiz-step-text">
                <span className="wiz-step-name">{name}</span>
                <span className="wiz-step-sub">{summaries[i]}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && <StepBasics draft={draft} update={update} nav={nav('Weiter zu Spielern', basicsOk)} />}
      {step === 1 && (
        <StepPlayers
          draft={draft}
          update={update}
          pool={pool}
          twoPots={twoPots}
          pots={pots}
          fixed={fixed}
          units={units}
          unitLabel={unit}
          problem={playersProblem}
          nav={nav('Weiter zu Modus', !playersProblem)}
        />
      )}
      {step === 2 && (
        <StepRules
          draft={draft}
          update={update}
          settings={settings}
          units={units}
          players={picked.length}
          twoPots={twoPots}
          nav={nav('Zur Auslosung', true)}
        />
      )}
    </main>
  )
}

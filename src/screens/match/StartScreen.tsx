import { useState } from 'react'
import type { TournamentView } from '../../domain/tournament'
import type { ID, Participant, Side } from '../../domain/types'
import { throwSequence } from '../../lib/matchInput'
import { Photo } from '../../ui/BoardCard'
import { Segmented } from '../../ui/controls'
import { Icon } from '../../ui/Icon'

const EYEBROW = { bull: 'Ausbullen', random: 'Zufall', first: 'Anwurf' } as const

/** „Wer beginnt?“ – Anwurf, Reihenfolge im Team und Board festlegen */
export function StartScreen({
  tv,
  mid,
  parts,
  names,
  board,
  canEdit,
  onStart,
}: {
  tv: TournamentView
  mid: string
  parts: [Participant, Participant]
  names: Record<ID, string>
  board: number | null
  canEdit: boolean
  onStart: (side: Side, board: number, order: [ID[], ID[]]) => void
}) {
  const rule = tv.t.settings.startRule
  const { count, slots } = tv.boards
  const [side, setSide] = useState<Side | null>(rule === 'first' ? 0 : null)
  const [orders, setOrders] = useState<[ID[], ID[]]>([parts[0].playerIds, parts[1].playerIds])
  const [chosen, setChosen] = useState<number>(board ?? slots.find((x) => !x.live)?.board ?? 1)

  if (!canEdit)
    return (
      <div className="mstart">
        <div className="mstart-head">
          <p className="meyebrow">Gleich geht's los</p>
          <h2 className="mstart-title">
            {parts[0].name} gegen {parts[1].name}
          </h2>
          <p className="mstart-intro">Das Spiel hat noch nicht begonnen{count > 1 && board ? ` – es wird auf Board ${board} gespielt` : ''}.</p>
        </div>
      </div>
    )

  const swap = (s: Side) =>
    setOrders((o) => {
      const next: [ID[], ID[]] = [o[0], o[1]]
      next[s] = [...o[s]].reverse()
      return next
    })
  const seq = side === null ? null : throwSequence(orders, side)
  const intro =
    rule === 'bull'
      ? 'Je ein Dart aufs Bull – wer näher dran ist, wirft im ersten Leg zuerst. Danach wird von Leg zu Leg abgewechselt.'
      : rule === 'random'
        ? 'Der Anwurf wird ausgelost. Danach wird von Leg zu Leg abgewechselt.'
        : `Laut Turnierregel beginnt ${parts[0].name} – das lässt sich hier noch ändern.`

  return (
    <div className="mstart">
      <div className="mstart-head">
        <p className="meyebrow">{EYEBROW[rule]}</p>
        <h2 className="mstart-title">Wer beginnt?</h2>
        <p className="mstart-intro">{intro}</p>
      </div>

      {count > 1 && (
        <div className="mstart-board">
          <span className="msmall">Board</span>
          <Segmented
            label="Auf welchem Board wird gespielt?"
            value={chosen}
            onChange={setChosen}
            options={slots.map((x) => ({ value: x.board, label: `Board ${x.board}`, disabled: !!x.live && x.live.plan.id !== mid }))}
          />
        </div>
      )}

      <div className="mstart-sides">
        {([0, 1] as Side[]).map((s) => {
          const sel = side === s
          const team = parts[s].playerIds.length > 1
          return (
            <div key={s} className={`mstart-side mstart-side-${s}${sel ? ' is-sel' : ''}`}>
              <button type="button" className="mstart-pick" aria-pressed={sel} onClick={() => setSide(s)}>
                <span className="mstart-photos is-on">
                  {orders[s].map((pid, i) => (
                    <Photo key={pid} name={names[pid] ?? '?'} active={sel && i === 0} />
                  ))}
                </span>
                <span className="mstart-name">{parts[s].name}</span>
                <span className={sel ? 'mstart-tag is-sel' : 'mstart-tag'}>
                  <Icon name="target" size={18} />
                  {sel ? 'Beginnt' : rule === 'bull' ? 'War näher am Bull' : 'Soll beginnen'}
                </span>
              </button>
              {team && (
                <p className="mstart-order">
                  Im Team zuerst: <strong>{names[orders[s][0]]}</strong>
                  <button type="button" className="mswap" onClick={() => swap(s)} aria-label={`Reihenfolge bei ${parts[s].name} tauschen`}>
                    <Icon name="swap" size={16} strokeWidth={2.2} />
                    tauschen
                  </button>
                </p>
              )}
            </div>
          )
        })}
      </div>

      <div className="mstart-foot">
        <button type="button" className="btn btn-outline btn-medium" onClick={() => setSide(Math.random() < 0.5 ? 0 : 1)}>
          <Icon name="shuffle" />
          Zufall entscheiden
        </button>
        <p className="mstart-seq" aria-live="polite">
          {seq ? `Reihenfolge: ${seq.map((id) => names[id] ?? '?').join(', ')} …` : rule === 'bull' ? 'Tippe auf die Seite, die näher am Bull war.' : 'Wähle, wer beginnt.'}
        </p>
        <button type="button" className="btn btn-primary mstart-go" disabled={side === null} onClick={() => side !== null && onStart(side, chosen, orders)}>
          Spiel starten
          <Icon name="play" size={20} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  )
}

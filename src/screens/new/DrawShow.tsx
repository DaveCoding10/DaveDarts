import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ID, Player, TournamentMode, TournamentSettings } from '../../domain/types'
import { candidates, drawAll, drawNext, drawSlots, isFixedLot, lotMembers, potForNext, remainingIn } from '../../lib/draw'
import { Photo } from '../../ui/BoardCard'
import { Icon } from '../../ui/Icon'
import { LogoMark } from '../../ui/Logo'

const SPIN_MS = 1400
const TICK_MS = 75

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Leerer Fotorahmen für einen noch offenen Platz */
function Empty({ size }: { size?: 'small' }) {
  return (
    <span className={size === 'small' ? 'dempty dempty-small' : 'dempty'} aria-hidden="true">
      ?
    </span>
  )
}

interface Props {
  title: string
  mode: TournamentMode
  twoPots: boolean
  players: Player[]
  /** Lostöpfe; feste Teams liegen als ein Los im ersten Topf */
  pots: ID[][]
  /** feste Teams */
  fixed: [ID, ID][]
  settings: TournamentSettings
  drawn: ID[]
  onChange: (drawn: ID[]) => void
  onBack: () => void
  onCreate: () => void
  busy: boolean
  error: string
}

/**
 * Auslosung im Look einer TV-Show: das gezogene Team groß in der Mitte,
 * daneben die Lostöpfe, darunter Gruppen bzw. K.O.-Spiele, die sich füllen.
 */
export function DrawShow({ title, mode, twoPots, players, pots, fixed, settings, drawn, onChange, onBack, onCreate, busy, error }: Props) {
  const team = mode === 'team'
  const per = team ? 2 : 1
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const name = (id: ID | undefined) => (id ? lotMembers(id).map((m) => byId.get(m)?.name ?? '?').join(' & ') : '')
  const isFixedPair = (a: ID | undefined, b: ID | undefined) => !!a && !!b && fixed.some(([x, y]) => x === a && y === b)
  const total = players.length
  const units = Math.ceil(total / per)
  const { slots, buckets } = useMemo(() => drawSlots(units, settings), [units, settings])

  const potNext = potForNext(pots, drawn, mode)
  const done = potNext < 0
  const [spin, setSpin] = useState<string | null>(null)
  // Spieler des zuletzt gezogenen Loses (ein festes Team sind zwei)
  const [fresh, setFresh] = useState<ID[]>([])
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), [])

  // Hinter der Show soll die Seite nicht mitscrollen
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  const next = useCallback(() => {
    if (spin !== null || done) return
    const commit = () => {
      const d = drawNext(pots, drawn, mode)
      setSpin(null)
      setFresh(d.slice(drawn.length))
      onChange(d)
    }
    const names = candidates(pots, drawn, mode).map((id) => name(id))
    if (reducedMotion() || names.length < 2) return commit()
    let i = Math.floor(Math.random() * names.length)
    setSpin(names[i])
    for (let t = TICK_MS; t < SPIN_MS; t += TICK_MS) {
      timers.current.push(window.setTimeout(() => setSpin(names[(i = (i + 1) % names.length)]), t))
    }
    timers.current.push(window.setTimeout(commit, SPIN_MS))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin, done, pots, drawn, mode, potNext, onChange])

  const undo = () => {
    if (spin !== null || !drawn.length) return
    setFresh([])
    // ein festes Team kommt als Ganzes zurück in den Topf
    const n = drawn.length
    const back = n >= 2 && n % 2 === 0 && isFixedPair(drawn[n - 2], drawn[n - 1]) ? 2 : 1
    onChange(drawn.slice(0, -back))
  }
  const rest = () => {
    if (spin !== null || done) return
    setFresh([])
    onChange(drawAll(pots, drawn, mode))
  }

  // Leertaste oder Pfeil nach rechts zieht das nächste Los
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, button, a')) return
      if (e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next])

  // Welche Einheit (Team oder Spieler) gerade auf der Bühne steht
  const filling = spin !== null ? drawn.length : null
  const stageIndex = filling !== null ? Math.floor(filling / per) : drawn.length % per ? Math.floor(drawn.length / per) : Math.max(0, drawn.length / per - 1)
  // Bei ungerader Spielerzahl hat das letzte Team nur einen Platz
  const sizeOf = (index: number) => Math.max(1, Math.min(per, total - index * per))
  const members = Array.from({ length: sizeOf(stageIndex) }, (_, k) => drawn[stageIndex * per + k])
  const slot = slots[stageIndex]
  const stageName = members.filter(Boolean).map(name).join(' & ')
  const unitWord = team ? 'Team' : 'Startplatz'

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.()
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }

  const unitRow = (index: number) => {
    const ids = Array.from({ length: sizeOf(index) }, (_, k) => drawn[index * per + k])
    const complete = ids.every(Boolean)
    const isFresh = ids.some((id) => !!id && fresh.includes(id))
    const label = ids.some(Boolean) ? ids.map((id) => (id ? name(id) : '…')).join(' & ') : `${unitWord} ${index + 1}`
    return (
      <div key={index} className={['dunit', isFresh ? 'is-fresh' : '', complete ? 'is-full' : ''].filter(Boolean).join(' ')}>
        <span className="dunit-n">{index + 1}</span>
        <span className="dunit-photos">
          {ids.map((id, k) =>
            id ? (
              <span key={k} className={fresh.includes(id) ? 'dmini is-active' : 'dmini'}>
                <Photo name="" />
              </span>
            ) : (
              <Empty key={k} size="small" />
            ),
          )}
        </span>
        <span className="dunit-name">{label}</span>
      </div>
    )
  }

  const freshFixed = fresh.length === 2
  const stageFixed = isFixedPair(members[0], members[1])
  const announce = fresh.length ? `${fresh.map(name).join(' & ')}${freshFixed ? ' (festes Team)' : ''} gezogen${slot ? ` · ${unitWord} ${stageIndex + 1} · ${slot.target}` : ''}` : ''

  return (
    <div className="draw" role="region" aria-label="Auslosung">
      <header className="draw-head">
        <div className="draw-brand">
          <LogoMark size={34} />
          <span className="draw-sep" aria-hidden="true" />
          <h1 className="draw-title">Auslosung · {title}</h1>
        </div>
        <div className="draw-head-right">
          <span className="draw-count">
            Los <strong>{drawn.length}</strong> / {total}
          </span>
          {document.fullscreenEnabled && (
            <button type="button" className="draw-icon-btn" onClick={fullscreen} aria-label="Vollbild" title="Vollbild">
              <Icon name="expand" size={20} />
            </button>
          )}
          <button type="button" className="draw-icon-btn" onClick={onBack} aria-label="Zurück zu den Regeln" title="Zurück zu den Regeln">
            <Icon name="close" size={20} />
          </button>
        </div>
      </header>

      <div className="draw-body">
        <section className="draw-stage" aria-label="Gezogen">
          <div className="draw-stage-head">
            <span className="draw-unit">
              {unitWord} {stageIndex + 1}
            </span>
            {slot && (
              <span className="draw-target">
                {slot.target}
                {slot.bye ? ' · Freilos' : ''}
              </span>
            )}
          </div>
          <div className={members.length > 1 ? 'draw-halves' : 'draw-halves draw-halves-one'}>
            {members.map((id, k) => {
              const spinning = filling !== null && filling === stageIndex * per + k
              const isFresh = !!id && fresh.includes(id)
              const potLabel = stageFixed ? 'Festes Team' : twoPots ? `Topf ${k + 1}` : `Los ${stageIndex * per + k + 1}`
              return (
                <div key={k} className={['draw-half', `draw-half-${k}`, isFresh || spinning ? 'is-on' : ''].join(' ')}>
                  {id ? (
                    <span key={id} className={isFresh ? 'draw-photo is-active pop' : 'draw-photo is-on'}>
                      <Photo name={name(id)} active={isFresh} />
                    </span>
                  ) : spinning ? (
                    <span className="draw-photo is-spinning">
                      <Photo name={spin ?? ''} />
                    </span>
                  ) : (
                    <span className="draw-photo">
                      <Empty />
                      <span className="draw-photo-name">?</span>
                    </span>
                  )}
                  <span className="draw-half-note">{isFresh ? `${potLabel} · gerade gezogen` : spinning ? `${potLabel} · wird gezogen …` : potLabel}</span>
                </div>
              )
            })}
          </div>
          <div className="draw-stage-name">{stageName || (drawn.length || spin !== null ? '' : 'Bereit?')}</div>
          <p className="sr-only" aria-live="polite">
            {announce}
          </p>
        </section>

        <section className="draw-pots" aria-label="Lostöpfe">
          {pots.map((pot, i) => {
            const left = remainingIn(pots, i, drawn)
            return (
              <div key={i} className={i === potNext ? 'dpot is-next' : 'dpot'}>
                <h2 className="dpot-title">
                  {twoPots ? `Topf ${i + 1}` : 'Noch im Topf'} · {left.length}
                  {twoPots && i === potNext && <span className="dpot-now">jetzt dran</span>}
                </h2>
                {left.length ? (
                  <ul className="dpot-list">
                    {pot.map((id) =>
                      !left.includes(id) ? null : isFixedLot(id) ? (
                        <li key={id} className="dpot-fixed" title={`${name(id)} · festes Team`}>
                          <span className="dpot-fixed-photos">
                            {lotMembers(id).map((m) => (
                              <Photo key={m} name={name(m)} />
                            ))}
                          </span>
                          <span className="dpot-fixed-label">festes Team</span>
                        </li>
                      ) : (
                        <li key={id}>
                          <Photo name={name(id)} />
                        </li>
                      ),
                    )}
                  </ul>
                ) : (
                  <p className="dpot-empty">Leer</p>
                )}
              </div>
            )
          })}
        </section>

        <section className="draw-targets" aria-label={settings.format === 'groups' ? 'Gruppen' : settings.format === 'ko' ? 'Erste K.O.-Runde' : 'Teilnehmer'}>
          {buckets.map((b, bi) => {
            const inBucket = slots.filter((s) => s.bucket === bi)
            const bye = settings.format === 'ko' && inBucket.length === 1
            return (
              <div key={b} className="dbucket">
                <span className="dbucket-tag">{b}</span>
                {inBucket.map((s) => unitRow(s.index))}
                {bye && (
                  <div className="dunit dunit-bye">
                    <span className="dunit-n" />
                    <span className="dunit-name">Freilos</span>
                  </div>
                )}
              </div>
            )
          })}
        </section>
      </div>

      <footer className="draw-foot">
        <button type="button" className="btn btn-outline btn-medium" onClick={onBack}>
          <Icon name="back" size={18} />
          Regeln
        </button>
        <div className="draw-actions">
          {error && <span className="error">Speichern fehlgeschlagen: {error}</span>}
          <button type="button" className="btn btn-outline btn-medium" onClick={undo} disabled={!drawn.length || spin !== null || busy}>
            <Icon name="undo" size={18} />
            Rückgängig
          </button>
          {done ? (
            <>
              <button type="button" className="btn btn-outline btn-medium" onClick={() => onChange([])} disabled={busy}>
                <Icon name="shuffle" size={18} />
                Neu auslosen
              </button>
              <button type="button" className="btn btn-primary draw-main" onClick={onCreate} disabled={busy}>
                {busy ? 'Wird angelegt …' : 'Turnier anlegen'}
                <Icon name="chev" size={20} strokeWidth={2.5} />
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-outline btn-medium" onClick={rest} disabled={spin !== null}>
                Rest auslosen
              </button>
              <button type="button" className="btn btn-primary draw-main" onClick={next} disabled={spin !== null}>
                <Icon name="shuffle" size={20} strokeWidth={2.5} />
                {twoPots ? `Los aus Topf ${potNext + 1}` : 'Nächstes Los'}
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  )
}

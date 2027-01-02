import { useState, type ReactNode } from 'react'
import { MAX_BOARDS } from '../../domain/boards'
import { koQualify, koRoundList, koRoundName, nameKey, nextPow2, qualifyRule } from '../../domain/tournament'
import type { Format, ID, InMode, InputMode, OutMode, Player, StartRule, TournamentSettings } from '../../domain/types'
import { newPlayer, planSummary } from '../../lib/draw'
import { dateDe } from '../../lib/format'
import { Photo } from '../../ui/BoardCard'
import { ControlRow, Segmented, Stepper, Switch } from '../../ui/controls'
import { Icon, type IconName } from '../../ui/Icon'
import { groupSizes, koOptions, suggestName, type Draft } from './draft'

type Update = (patch: Partial<Draft>) => void

function Aside({ title, children, nav }: { title: string; children: ReactNode; nav: ReactNode }) {
  return (
    <aside className="wiz-aside">
      <h2 className="wiz-aside-title">{title}</h2>
      {children}
      {nav}
    </aside>
  )
}

function DraftHead({ draft }: { draft: Draft }) {
  return (
    <div>
      <div className="wiz-name">{draft.name.trim() || 'Ohne Namen'}</div>
      <div className="meta wiz-date">
        <Icon name="cal" size={15} />
        {dateDe(draft.date, true)}
      </div>
      {draft.noStats && (
        <div className="meta wiz-date wiz-test">
          <Icon name="info" size={15} />
          Testturnier – zählt nicht für die Statistik
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Schritt 1: Grunddaten

function ChoiceCard({ on, icon, title, text, onClick }: { on: boolean; icon: IconName; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={on ? 'choice is-on' : 'choice'} onClick={onClick}>
      <span className="choice-top">
        <Icon name={icon} size={24} />
        {on && (
          <span className="choice-check">
            <Icon name="check" size={13} strokeWidth={3.5} />
          </span>
        )}
      </span>
      <span className="choice-title">{title}</span>
      <span className="choice-text">{text}</span>
    </button>
  )
}

export function StepBasics({ draft, update, nav }: { draft: Draft; update: Update; nav: ReactNode }) {
  return (
    <div className="wiz-body">
      <section className="wiz-main wiz-form" aria-label="Grunddaten">
        <label className="field">
          <span className="label">Name</span>
          <input className="input" value={draft.name} maxLength={60} onChange={(e) => update({ name: e.target.value })} placeholder="z. B. Neujahrsturnier 2027" />
        </label>
        <label className="field wiz-date-field">
          <span className="label">Datum</span>
          <input
            className="input"
            type="date"
            value={draft.date}
            onChange={(e) => {
              const date = e.target.value
              // Den Namensvorschlag mitnehmen, solange er nicht von Hand geändert wurde
              update(draft.name === suggestName(draft.date) ? { date, name: suggestName(date) } : { date })
            }}
          />
        </label>
        <div className="field">
          <span className="label">Spielart</span>
          <div className="choices" role="radiogroup" aria-label="Spielart">
            <ChoiceCard on={draft.mode === 'single'} icon="user" title="Einzel" text="Jeder spielt für sich." onClick={() => update({ mode: 'single' })} />
            <ChoiceCard
              on={draft.mode === 'team'}
              icon="people"
              title="Zweier-Teams"
              text="Je zwei Spieler werfen abwechselnd für ihr Team. Die Teams werden ausgelost."
              onClick={() => update({ mode: 'team' })}
            />
          </div>
        </div>
        <ControlRow label="Für die Statistik zählen" note="Aus für Testturniere – dann tauchen ihre Ergebnisse nicht in den Rekorden und der Ewigen Tabelle auf.">
          <Switch label="Für die Statistik zählen" checked={!draft.noStats} onChange={(on) => update({ noStats: !on })} />
        </ControlRow>
      </section>
      <Aside title="Dein Turnier" nav={nav}>
        <DraftHead draft={draft} />
        <p className="wiz-hint">
          <Icon name="people" size={16} />
          Als Nächstes wählst du aus, wer mitspielt.
          {draft.mode === 'team' && ' Bei Zweier-Teams kannst du die Spieler auf zwei Lostöpfe verteilen.'}
        </p>
      </Aside>
    </div>
  )
}

// ---------------------------------------------------------------- Schritt 2: Spieler

/** Ausgewählte Spieler in den Topf legen, den die Spielerliste vorschlägt */
function suggestedPots(picks: Record<ID, number>, pool: Player[]): Record<ID, number> {
  const out = { ...picks }
  for (const p of pool) if (out[p.id] && (p.pot === 1 || p.pot === 2)) out[p.id] = p.pot
  return out
}

export function StepPlayers({
  draft,
  update,
  pool,
  twoPots,
  pots,
  fixed,
  units,
  unitLabel,
  problem,
  nav,
}: {
  draft: Draft
  update: Update
  pool: Player[]
  twoPots: boolean
  pots: ID[][]
  /** feste Teams (nur die gültigen) */
  fixed: [ID, ID][]
  units: number
  unitLabel: string
  problem: string
  nav: ReactNode
}) {
  const team = draft.mode === 'team'
  const [filter, setFilter] = useState<'all' | 'picked'>('all')
  const [query, setQuery] = useState('')
  const [activePot, setActivePot] = useState(1)
  const [newName, setNewName] = useState('')
  const [addError, setAddError] = useState('')
  // Festes Team anlegen: false = aus, null = erster Spieler fehlt, sonst der erste Spieler
  const [pairing, setPairing] = useState<ID | null | false>(false)
  const target = twoPots ? activePot : 1
  const nameOf = (id: ID) => pool.find((p) => p.id === id)?.name ?? '?'
  const partnerOf = new Map<ID, ID>()
  for (const [a, b] of fixed) {
    partnerOf.set(a, b)
    partnerOf.set(b, a)
  }
  const pickedCount = Object.keys(draft.picks).filter((id) => pool.some((p) => p.id === id)).length

  // Lostopf-Vorschläge aus der Spielerliste, die von der Auswahl abweichen
  const differs = twoPots ? pool.filter((p) => draft.picks[p.id] && (p.pot === 1 || p.pot === 2) && draft.picks[p.id] !== p.pot).length : 0

  const q = nameKey(query)
  const list = pool.filter((p) => (filter === 'all' || draft.picks[p.id]) && (!q || nameKey(p.name).includes(q)))

  function toggle(p: Player) {
    if (pairing !== false) return pairWith(p)
    const picks = { ...draft.picks }
    const cur = picks[p.id]
    // Ein Spieler aus einem festen Team: Antippen nimmt ihn heraus und löst das Team auf
    if (partnerOf.has(p.id)) {
      delete picks[p.id]
      return update({ picks, fixed: fixed.filter((f) => !f.includes(p.id)) })
    }
    if (cur && (!twoPots || cur === target)) delete picks[p.id]
    else picks[p.id] = target
    update({ picks })
  }

  function pairWith(p: Player) {
    if (partnerOf.has(p.id)) return
    if (pairing === null) return setPairing(p.id)
    if (pairing === p.id) return setPairing(null)
    const first = pairing as ID
    const picks = { ...draft.picks }
    for (const id of [first, p.id]) if (!picks[id]) picks[id] = target
    update({ picks, fixed: [...fixed, [first, p.id]] })
    setPairing(false)
  }

  const unpair = (pair: [ID, ID]) => update({ fixed: fixed.filter((f) => f !== pair) })

  function add() {
    const name = newName.trim().replace(/\s+/g, ' ')
    if (!name) return
    const existing = pool.find((p) => nameKey(p.name) === nameKey(name))
    if (existing) {
      if (draft.picks[existing.id] === target) {
        setAddError(`${existing.name} ist schon ausgewählt.`)
        return
      }
      update({ picks: { ...draft.picks, [existing.id]: target } })
    } else {
      const p = newPlayer(name)
      update({ added: [...draft.added, p], picks: { ...draft.picks, [p.id]: target } })
    }
    setNewName('')
    setAddError('')
  }

  return (
    <div className="wiz-body">
      <section className="wiz-main" aria-label="Spieler">
        <div className="wiz-bar">
          <h2 className="wiz-h2">Wer spielt mit?</h2>
          <div className="wiz-tools">
            <div className="chips" role="group" aria-label="Anzeigen">
              <button type="button" className={filter === 'all' ? 'chip is-on' : 'chip'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                Alle <span className="chip-count">{pool.length}</span>
              </button>
              <button type="button" className={filter === 'picked' ? 'chip is-on' : 'chip'} aria-pressed={filter === 'picked'} onClick={() => setFilter('picked')}>
                Ausgewählt <span className="chip-count">{pickedCount}</span>
              </button>
            </div>
            <label className="search">
              <Icon name="search" size={16} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Spieler suchen" aria-label="Spieler suchen" />
            </label>
          </div>
        </div>

        {twoPots && (
          <div className="pot-picker">
            <span className="pot-picker-label">Antippen legt in</span>
            <Segmented
              label="Antippen legt in"
              value={activePot}
              onChange={setActivePot}
              options={[
                { value: 1, label: `Topf 1 · ${pots[0].length}` },
                { value: 2, label: `Topf 2 · ${pots[1].length}` },
              ]}
            />
            <span className="pot-picker-note">{activePot === 1 ? 'Topf 1: die etwas Stärkeren' : 'Topf 2: die anderen'}</span>
            {differs > 0 && (
              <button type="button" className="btn btn-outline btn-mini pot-suggest" onClick={() => update({ picks: suggestedPots(draft.picks, pool) })}>
                Töpfe aus der Spielerliste ({differs})
              </button>
            )}
          </div>
        )}

        {pairing !== false && (
          <div className="fixed-bar" role="status">
            <Icon name="people" size={20} />
            <span>{pairing ? <>Jetzt den Partner von <strong>{nameOf(pairing)}</strong> antippen</> : 'Festes Team: Tippe die zwei Spieler an, die zusammen spielen'}</span>
            <button type="button" className="btn btn-outline btn-mini" onClick={() => setPairing(false)}>
              Abbrechen
            </button>
          </div>
        )}

        <ul className={pairing !== false ? 'ptiles is-pairing' : 'ptiles'}>
          {list.map((p) => {
            const pot = draft.picks[p.id]
            const mate = partnerOf.get(p.id)
            const cls = ['ptile', pot ? 'is-picked' : '', twoPots && pot && !mate ? `pot-${pot}` : '', mate ? 'is-fixed' : '', pairing === p.id ? 'is-first' : ''].filter(Boolean).join(' ')
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={cls}
                  aria-pressed={!!pot}
                  aria-label={mate ? `${p.name}, festes Team mit ${nameOf(mate)}` : pot ? `${p.name}${twoPots ? `, Topf ${pot}` : ''}, ausgewählt` : p.name}
                  disabled={pairing !== false && !!mate}
                  onClick={() => toggle(p)}
                >
                  <span className="ptile-badge" aria-hidden="true">
                    {mate ? <Icon name="people" size={14} strokeWidth={2.5} /> : pot ? twoPots ? pot : <Icon name="check" size={15} strokeWidth={3} /> : null}
                  </span>
                  <span className={pot ? 'is-on' : ''}>
                    <Photo name={p.name} />
                  </span>
                  {mate && <span className="ptile-mate">mit {nameOf(mate)}</span>}
                </button>
              </li>
            )
          })}
          <li className="ptile-add">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                add()
              }}
            >
              <Icon name="plus" size={24} strokeWidth={2.5} />
              <input
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value)
                  setAddError('')
                }}
                placeholder="Neuer Spieler"
                aria-label="Name des neuen Spielers"
                maxLength={30}
              />
              <button type="submit" className="btn btn-primary btn-mini" disabled={!newName.trim()}>
                Dazu{twoPots ? ` in Topf ${activePot}` : ''}
              </button>
            </form>
          </li>
        </ul>
        {addError && <p className="error">{addError}</p>}
        {!pool.length && <p className="muted">Noch keine Spieler gespeichert – leg sie mit „Neuer Spieler“ an. Beim nächsten Turnier stehen sie dann hier.</p>}
      </section>

      <Aside title="Dein Turnier" nav={nav}>
        <DraftHead draft={draft} />
        {team && (
          <ControlRow label="Zwei Lostöpfe" note="Jedes Team bekommt einen Spieler aus jedem Topf.">
            <Switch label="Zwei Lostöpfe" checked={draft.twoPots} onChange={(twoPots) => update(twoPots ? { twoPots, picks: suggestedPots(draft.picks, pool) } : { twoPots })} />
          </ControlRow>
        )}
        {team && (
          <div className="fixed-box">
            <div className="fixed-head">
              <span className="label">Feste Teams</span>
              <span className="field-note">werden nicht zugelost</span>
            </div>
            {fixed.length > 0 && (
              <ul className="fixed-list">
                {fixed.map((pair) => (
                  <li key={pair.join('+')}>
                    <Icon name="people" size={16} />
                    <span>{pair.map(nameOf).join(' & ')}</span>
                    <button type="button" className="fixed-remove" onClick={() => unpair(pair)} aria-label={`Festes Team ${pair.map(nameOf).join(' & ')} auflösen`} title="Auflösen">
                      <Icon name="close" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {pairing === false ? (
              <button type="button" className="btn btn-outline btn-mini" onClick={() => setPairing(null)}>
                <Icon name="plus" size={14} strokeWidth={2.5} />
                Festes Team
              </button>
            ) : (
              <button type="button" className="btn btn-outline btn-mini" onClick={() => setPairing(false)}>
                Abbrechen
              </button>
            )}
            {fixed.length > 0 && <p className="field-note">Kommt als ein Los in die Auslosung – so landet es trotzdem per Los in einer Gruppe.</p>}
          </div>
        )}
        {twoPots ? (
          <div className="pot-sum">
            <div className="pot-sum-box pot-1">
              <span className="pot-sum-n">{pots[0].length}</span>
              <span className="pot-sum-label">Topf 1</span>
            </div>
            <span className="pot-sum-plus" aria-hidden="true">
              +
            </span>
            <div className="pot-sum-box pot-2">
              <span className="pot-sum-n">{pots[1].length}</span>
              <span className="pot-sum-label">Topf 2</span>
            </div>
            {fixed.length > 0 && (
              <>
                <span className="pot-sum-plus" aria-hidden="true">
                  +
                </span>
                <div className="pot-sum-box pot-fixed">
                  <span className="pot-sum-n">{fixed.length}</span>
                  <span className="pot-sum-label">fest</span>
                </div>
              </>
            )}
            <span className="pot-sum-plus" aria-hidden="true">
              =
            </span>
            <div className="pot-sum-box">
              <span className="pot-sum-n">{units}</span>
              <span className="pot-sum-label">{unitLabel}</span>
            </div>
          </div>
        ) : (
          <div className="wiz-count">
            <span className="wiz-count-n">{pickedCount}</span>
            <span className="wiz-count-text">
              <strong>Spieler ausgewählt</strong>
              {team
                ? fixed.length
                  ? `ergibt ${units} Zweier-Teams – ${fixed.length === 1 ? 'eins steht fest' : `${fixed.length} stehen fest`}, die anderen werden ausgelost.`
                  : `ergibt ${units} Zweier-Teams – sie werden ausgelost.`
                : 'Die Startplätze werden ausgelost.'}
            </span>
          </div>
        )}
        {problem && pickedCount > 0 ? (
          <p className="wiz-problem">{problem}</p>
        ) : (
          team &&
          !twoPots &&
          !fixed.length &&
          pickedCount % 2 === 1 && (
            <p className="wiz-hint">
              <Icon name="people" size={16} />
              Ungerade Zahl: Einer spielt allein – oder du nimmst noch jemanden dazu.
            </p>
          )
        )}
      </Aside>
    </div>
  )
}

// ---------------------------------------------------------------- Schritt 3: Modus & Regeln

const FORMATS: { value: Format; icon: IconName; title: string; text: string }[] = [
  { value: 'ko', icon: 'bracket', title: 'K.O.', text: 'Wer verliert, ist raus.' },
  { value: 'groups', icon: 'grid', title: 'Gruppen + K.O.', text: 'Erst Gruppen, dann die Besten in den Baum.' },
  { value: 'league', icon: 'list', title: 'Jeder gegen jeden', text: 'Eine Tabelle, alle spielen gegeneinander.' },
]

function sizeText(units: number, groups: number, unit: string): string {
  const lo = Math.floor(units / groups)
  const hi = Math.ceil(units / groups)
  return lo === hi ? `${lo} ${unit} pro Gruppe` : `${lo}–${hi} ${unit} pro Gruppe`
}

/** Grobe Dauer: je Leg etwa 7 Minuten (legs = erwartete Legs aller Spiele, siehe planSummary). */
function hours(legs: number, s: TournamentSettings): string {
  const minutes = ((legs / Math.max(1, s.boards ?? 1)) * 7) / 60
  const h = Math.max(0.5, Math.round(minutes * 2) / 2)
  return `≈ ${h.toLocaleString('de-DE')} h`
}

export function StepRules({
  draft,
  update,
  settings: s,
  units,
  players,
  twoPots,
  nav,
}: {
  draft: Draft
  update: Update
  settings: TournamentSettings
  units: number
  players: number
  twoPots: boolean
  nav: ReactNode
}) {
  const team = draft.mode === 'team'
  const unit = team ? 'Teams' : 'Spieler'
  const set = (patch: Partial<TournamentSettings>) => update({ settings: { ...s, ...patch } })
  const setMatch = (patch: Partial<TournamentSettings['match']>) => set({ match: { ...s.match, ...patch } })
  const maxGroups = Math.max(1, Math.floor(units / 2))
  const sum = planSummary(units, s)
  const koChoices = koOptions(units, s.groupCount)
  const rule = koQualify(s, groupSizes(units, s.groupCount))
  const ruleText = qualifyRule(rule.perGroup, rule.extra, s.groupCount)
  const koSize = nextPow2(Math.max(2, sum.koTeams))
  const byes = koSize - sum.koTeams
  const hasKo = s.format !== 'league'
  // Länge der K.-o.-Runden: Best of X Legs – oder Sätze, wenn mit Sätzen gespielt wird
  const withSets = s.match.bestOfSets > 1
  const baseBestOf = withSets ? s.match.bestOfSets : s.match.bestOfLegs
  const others = s.format === 'groups' ? 'die Gruppenspiele' : 'die übrigen Spiele'
  const koRounds = hasKo ? koRoundList(koSize, s.thirdPlace) : []
  const setKoBestOf = (key: string, n: number) => {
    const next = { ...s.koBestOf }
    if (n === baseBestOf) delete next[key]
    else next[key] = n
    set({ koBestOf: next })
  }

  const flow: [string, string][] = []
  if (team) flow.push([`${players} Spieler → ${units} Teams`, twoPots ? 'je einer aus Topf 1 und Topf 2' : 'werden per Los gezogen'])
  if (s.format === 'groups') {
    flow.push([`${s.groupCount} ${s.groupCount === 1 ? 'Gruppe' : 'Gruppen'} · ${sizeText(units, s.groupCount, unit)}`, `${sum.groupMatches} Gruppenspiele, jeder gegen jeden`])
  }
  if (s.format === 'league') flow.push([`Alle gegen alle · ${units} ${unit}`, `${sum.groupMatches} Spiele, eine Tabelle`])
  if (hasKo) {
    flow.push([
      `${sum.koTeams} ${unit} im K.O.-Baum`,
      `ab dem ${koRoundName(koSize / 2)}${byes ? ` · ${byes} ${byes === 1 ? 'Freilos' : 'Freilose'}` : ''}`,
    ])
    flow.push([koSize >= 4 ? 'Halbfinale und Finale' : 'Finale', s.thirdPlace && koSize >= 4 ? 'dazu das Spiel um Platz 3' : `insgesamt ${sum.matches} Spiele`])
  }

  return (
    <div className="wiz-body">
      <div className="wiz-main wiz-rules">
        <section className="wiz-card" aria-label="Modus">
          <h2 className="wiz-card-title">Modus</h2>
          <div className="choices choices-3" role="radiogroup" aria-label="Modus">
            {FORMATS.map((f) => (
              <ChoiceCard key={f.value} on={s.format === f.value} icon={f.icon} title={f.title} text={f.text} onClick={() => set({ format: f.value })} />
            ))}
          </div>
          {s.format === 'groups' && (
            <>
              <ControlRow label="Gruppen" note={sizeText(units, s.groupCount, unit)}>
                <Stepper label="Gruppen" value={s.groupCount} min={1} max={maxGroups} onChange={(groupCount) => set({ groupCount })} />
              </ControlRow>
              <ControlRow label="K.-o.-Runde ab" note={`Weiter: ${ruleText}`}>
                <Segmented
                  label="K.-o.-Runde ab"
                  value={s.koSize ?? rule.size}
                  onChange={(koSize) => set({ koSize, qualifiersPerGroup: Math.max(1, Math.floor(koSize / s.groupCount)) })}
                  options={koChoices.map((size) => ({ value: size, label: koRoundName(size / 2) }))}
                />
              </ControlRow>
            </>
          )}
          {hasKo && koSize >= 4 && (
            <ControlRow label="Spiel um Platz 3">
              <Switch label="Spiel um Platz 3" checked={s.thirdPlace} onChange={(thirdPlace) => set({ thirdPlace })} />
            </ControlRow>
          )}
        </section>

        <section className="wiz-card" aria-label="Regeln">
          <h2 className="wiz-card-title">Regeln</h2>
          <div className="rule-grid">
            <div className="field">
              <span className="label">Startpunkte</span>
              <Segmented
                label="Startpunkte"
                value={s.match.startScore}
                onChange={(startScore) => setMatch({ startScore })}
                options={[301, 501, 701].map((v) => ({ value: v, label: String(v) }))}
              />
            </div>
            <div className="field">
              <span className="label">Check-out</span>
              <Segmented<OutMode>
                label="Check-out"
                value={s.match.outMode}
                onChange={(outMode) => setMatch({ outMode })}
                options={[
                  { value: 'double', label: 'Double' },
                  { value: 'master', label: 'Master' },
                  { value: 'straight', label: 'Single' },
                ]}
              />
            </div>
            <div className="field">
              <span className="label">Check-in</span>
              <Segmented<InMode>
                label="Check-in"
                value={s.match.inMode}
                onChange={(inMode) => setMatch({ inMode })}
                options={[
                  { value: 'straight', label: 'Straight' },
                  { value: 'double', label: 'Double' },
                ]}
              />
            </div>
            <div className="field">
              <span className="label">Wer beginnt</span>
              <Segmented<StartRule>
                label="Wer beginnt"
                value={s.startRule}
                onChange={(startRule) => set({ startRule })}
                options={[
                  { value: 'bull', label: 'Ausbullen' },
                  { value: 'random', label: 'Zufall' },
                ]}
              />
            </div>
            <div className="field rule-wide">
              <span className="label">Eingabe</span>
              <Segmented<InputMode>
                label="Eingabe"
                value={s.inputMode}
                onChange={(inputMode) => set({ inputMode })}
                options={[
                  { value: 'visit', label: 'Ganze Aufnahme' },
                  { value: 'darts', label: 'Einzelne Darts' },
                ]}
              />
            </div>
          </div>
          <ControlRow label="Best of" note={s.format === 'groups' ? 'Legs pro Spiel in der Gruppenphase' : withSets ? 'Legs pro Satz' : 'Legs pro Spiel'}>
            <Stepper label="Best of Legs" value={s.match.bestOfLegs} min={1} max={21} step={2} unit="Legs" onChange={(bestOfLegs) => setMatch({ bestOfLegs })} />
          </ControlRow>
          <ControlRow label="Sätze" note={withSets ? `Best of ${s.match.bestOfSets} Sätze` : 'ohne Sätze'}>
            <Stepper
              label="Best of Sätze"
              value={s.match.bestOfSets}
              min={1}
              max={7}
              step={2}
              // mit bzw. ohne Sätze zählt die Länge der K.-o.-Runden etwas anderes – dann gilt wieder überall die normale Länge
              onChange={(bestOfSets) => set({ match: { ...s.match, bestOfSets }, ...(bestOfSets > 1 !== withSets ? { koBestOf: {} } : {}) })}
            />
          </ControlRow>
          {koRounds.length > 0 && (
            <div className="ko-len" role="group" aria-label="Länge der K.-o.-Runden">
              <span className="ko-len-title">Länge der K.-o.-Runden</span>
              {koRounds.map((r) => {
                const own = s.koBestOf?.[r.key]
                return (
                  <ControlRow key={r.key} label={r.name} note={own && own !== baseBestOf ? `eigene Länge · sonst Best of ${baseBestOf}` : `wie ${others}`}>
                    <Stepper
                      label={`Best of ${r.name}`}
                      value={own ?? baseBestOf}
                      min={1}
                      max={withSets ? 7 : 21}
                      step={2}
                      unit={withSets ? 'Sätze' : 'Legs'}
                      onChange={(n) => setKoBestOf(r.key, n)}
                    />
                  </ControlRow>
                )
              })}
            </div>
          )}
          <ControlRow
            label="Darts pro Leg"
            note={s.match.maxDarts ? `höchstens ${s.match.maxDarts} pro Seite (${s.match.maxDarts / 3} Aufnahmen) – dann wird ausgebullt` : 'ohne Limit – bis einer auscheckt'}
          >
            <Segmented
              label="Darts pro Leg"
              value={s.match.maxDarts ?? 0}
              onChange={(maxDarts) => setMatch({ maxDarts })}
              options={[45, 60, 75, 90, 0].map((v) => ({ value: v, label: v ? String(v) : 'Ohne' }))}
            />
          </ControlRow>
          <ControlRow label="Boards" note="Dartscheiben, auf denen gleichzeitig gespielt wird">
            <Stepper label="Boards" value={s.boards ?? 1} min={1} max={MAX_BOARDS} onChange={(boards) => set({ boards })} />
          </ControlRow>
        </section>
      </div>

      <Aside title="So läuft's ab" nav={nav}>
        <ol className="flow">
          {flow.map(([a, b], i) => (
            <li key={i}>
              <span className="flow-n">{i + 1}</span>
              <span className="flow-text">
                <strong>{a}</strong>
                <span>{b}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="flow-stats">
          <div className="flow-stat">
            <span className="flow-stat-label">Spiele</span>
            <span className="flow-stat-value">{sum.matches}</span>
          </div>
          <div className="flow-stat">
            <span className="flow-stat-label">Dauer auf {s.boards ?? 1} {(s.boards ?? 1) === 1 ? 'Board' : 'Boards'}</span>
            <span className="flow-stat-value">{hours(sum.legs, s)}</span>
          </div>
        </div>
        <p className="wiz-hint">
          <Icon name="clock" size={16} />
          Grob geschätzt mit etwa 7 Minuten pro Leg.
        </p>
      </Aside>
    </div>
  )
}

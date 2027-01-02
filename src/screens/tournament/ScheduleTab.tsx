import { useState } from 'react'
import type { TournamentView } from '../../domain/tournament'
import { scheduleSections, type ScheduleFilter, type ScheduleSection } from '../../lib/schedule'
import { Icon } from '../../ui/Icon'
import { MatchRow } from '../../ui/MatchRow'

const filterKey = (f: ScheduleFilter) => (typeof f === 'string' ? f : f.group)

function note(s: ScheduleSection): string {
  if (s.bestOf) return `${s.bestOf} · ${progress(s)}`
  return progress(s)
}

function progress(s: ScheduleSection): string {
  if (s.total === 0) return 'nur Freilose'
  if (s.done === s.total) return `${s.done} von ${s.total} Spielen beendet`
  if (s.live || s.done) return `läuft · ${s.done} von ${s.total} beendet`
  return `${s.total} ${s.total === 1 ? 'Spiel' : 'Spiele'}`
}

export function ScheduleTab({ tv, canEdit }: { tv: TournamentView; canEdit: boolean }) {
  const [filter, setFilter] = useState<ScheduleFilter>('all')
  // Abschnitte, die der Nutzer auf- oder zugeklappt hat (sonst: fertige Abschnitte zu)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const sections = scheduleSections(tv, filter)
  const format = tv.t.settings.format

  const filters: { f: ScheduleFilter; label: string; count?: number }[] = [{ f: 'all', label: 'Alle', count: tv.total }]
  if (format === 'groups') for (const g of tv.t.groups) filters.push({ f: { group: g.id }, label: g.name })
  if (format === 'groups') filters.push({ f: 'ko', label: 'K.O.-Runde' })

  const isOpen = (s: ScheduleSection) => toggled[s.key] ?? !(s.total > 0 && s.done === s.total && s.matches.length > 1)

  return (
    <div className="sched">
      <div className="sched-head">
        <h2 className="tab-title">Spielplan</h2>
        {filters.length > 1 && (
          <div className="chips" role="group" aria-label="Spiele filtern">
            {filters.map(({ f, label, count }) => {
              const on = filterKey(f) === filterKey(filter)
              return (
                <button key={filterKey(f)} type="button" className={on ? 'chip is-on' : 'chip'} aria-pressed={on} onClick={() => setFilter(f)}>
                  {label}
                  {count !== undefined && <span className="chip-count">{count}</span>}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {sections.map((s) => {
        const open = isOpen(s)
        const done = s.total > 0 && s.done === s.total
        return (
          <section key={s.key} className="sched-sec" aria-label={s.title}>
            <button
              type="button"
              className={done ? 'sec-toggle is-done' : 'sec-toggle'}
              aria-expanded={open}
              onClick={() => setToggled((t) => ({ ...t, [s.key]: !open }))}
            >
              <span className="sec-title">{s.title}</span>
              <span className="sec-note">
                {done && <Icon name="check" size={16} strokeWidth={2.5} />}
                {note(s)}
              </span>
              <span className="sec-line" aria-hidden="true" />
              <span className="sec-more">{open ? 'Zuklappen' : 'Anzeigen'}</span>
              <Icon name={open ? 'down' : 'chev'} size={18} />
            </button>
            {open && (
              <ul className="mlist">
                {s.matches.map((m) => (
                  <MatchRow key={m.plan.id} tv={tv} m={m} canEdit={canEdit} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

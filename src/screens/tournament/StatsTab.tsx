import { useState } from 'react'
import { average, doubleRate, firstNine, type StatLine } from '../../domain/stats'
import { tournamentStats, type StatsBy, type TournamentView } from '../../domain/tournament'
import { fmt2, pct } from '../../lib/format'
import { recordTiles } from '../../lib/records'

const dash = (n: number) => (n ? String(n) : '–')

export function StatsTab({ tv }: { tv: TournamentView }) {
  const team = tv.t.mode === 'team'
  const [by, setBy] = useState<StatsBy>(team ? 'participant' : 'player')
  const lines = tournamentStats(tv, by).sort((a, b) => average(b) - average(a) || a.name.localeCompare(b.name))
  const played = lines.filter((l) => l.darts > 0)
  const tiles = recordTiles(lines)

  return (
    <div className="stats">
      <div className="sched-head">
        <h2 className="tab-title">Statistik</h2>
        {team && (
          <div className="chips" role="group" aria-label="Statistik für">
            {(
              [
                ['participant', 'Teams'],
                ['player', 'Spieler'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" className={by === k ? 'chip is-on' : 'chip'} aria-pressed={by === k} onClick={() => setBy(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {played.length === 0 ? (
        <p className="tab-note">Sobald die ersten Aufnahmen eingetragen sind, stehen hier Averages, Höchstwerte und Checkouts.</p>
      ) : (
        <>
          <div className="tiles">
            {tiles.map((t) => (
              <div key={t.label} className="tile">
                <span className="tile-label">{t.label}</span>
                <span className="tile-value">{t.value}</span>
                <span className="tile-who ellipsis">{t.who}</span>
              </div>
            ))}
          </div>
          <div className="table-scroll">
            <table className="table table-stats">
              <thead>
                <tr>
                  <th scope="col" className="c-name">
                    {by === 'participant' ? 'Team' : 'Spieler'}
                  </th>
                  <th scope="col">Sp.</th>
                  <th scope="col">S:N</th>
                  <th scope="col">Legs</th>
                  <th scope="col">Ø</th>
                  <th scope="col">First 9</th>
                  <th scope="col">180</th>
                  <th scope="col">140+</th>
                  <th scope="col">100+</th>
                  <th scope="col">Höchste</th>
                  <th scope="col">Finish</th>
                  <th scope="col">Doppel</th>
                  <th scope="col">Bestes Leg</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l: StatLine) => (
                  <tr key={l.key}>
                    <th scope="row" className="c-name">
                      {l.name}
                    </th>
                    <td>{l.matches}</td>
                    <td>
                      {l.won}:{l.lost}
                    </td>
                    <td>
                      {l.legsWon}:{l.legsLost}
                    </td>
                    <td>
                      <strong>{l.darts ? fmt2(average(l)) : '–'}</strong>
                    </td>
                    <td>{l.f9Darts ? fmt2(firstNine(l)) : '–'}</td>
                    <td>{dash(l.t180)}</td>
                    <td>{dash(l.t140)}</td>
                    <td>{dash(l.t100)}</td>
                    <td>{dash(l.highScore)}</td>
                    <td>{dash(l.highFinish)}</td>
                    <td>{l.doubleDarts ? pct(doubleRate(l)) : '–'}</td>
                    <td>{l.bestLeg ? `${l.bestLeg} Darts` : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

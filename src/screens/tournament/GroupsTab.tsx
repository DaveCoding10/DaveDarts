import type { TournamentView } from '../../domain/tournament'
import { qualifyText } from '../../lib/schedule'
import { GroupTable } from '../../ui/GroupTable'

export function GroupsTab({ tv }: { tv: TournamentView }) {
  const league = tv.t.settings.format === 'league'
  const rule = qualifyText(tv)
  return (
    <div className="groups">
      <div className="sched-head">
        <h2 className="tab-title">{league ? 'Tabelle' : 'Gruppen'}</h2>
        <p className="tab-note">
          {league
            ? 'Jeder gegen jeden. Sieg = 2 Punkte; bei Gleichstand zählen Leg-Differenz, gewonnene Legs und der Average.'
            : `Weiter in die K.-o.-Runde: ${rule} (gold markiert). Sieg = 2 Punkte; bei Gleichstand zählen Leg-Differenz, gewonnene Legs und der Average.${rule.includes('besten') || rule.includes('beste ') ? ' Die Besten über alle Gruppen werden je Spiel verglichen.' : ''}`}
        </p>
      </div>
      <div className={league ? 'groups-grid is-single' : 'groups-grid'}>
        {tv.t.groups.map((g) => (
          <GroupTable key={g.id} tv={tv} groupId={g.id} full title={!league} />
        ))}
      </div>
    </div>
  )
}

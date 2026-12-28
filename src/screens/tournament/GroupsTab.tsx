import type { TournamentView } from '../../domain/tournament'
import { qualifiers } from '../../lib/schedule'
import { GroupTable } from '../../ui/GroupTable'

export function GroupsTab({ tv }: { tv: TournamentView }) {
  const league = tv.t.settings.format === 'league'
  const q = qualifiers(tv)
  return (
    <div className="groups">
      <div className="sched-head">
        <h2 className="tab-title">{league ? 'Tabelle' : 'Gruppen'}</h2>
        <p className="tab-note">
          {league
            ? 'Jeder gegen jeden. Sieg = 2 Punkte; bei Gleichstand zählen Leg-Differenz, gewonnene Legs und der Average.'
            : `Die ersten ${q} jeder Gruppe (gold markiert) kommen in die K.O.-Runde. Sieg = 2 Punkte; bei Gleichstand zählen Leg-Differenz, gewonnene Legs und der Average.`}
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

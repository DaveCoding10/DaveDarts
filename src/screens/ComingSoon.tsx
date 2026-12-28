import { Link, useParams } from 'react-router-dom'
import { dateDe } from '../lib/format'
import { useTournament } from '../store/StoreContext'
import { Icon } from '../ui/Icon'

/** Platzhalter für Bereiche, die in den nächsten Schritten gebaut werden. */
export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <main className="page page-narrow">
      <h1 className="page-title">{title}</h1>
      <div className="card stack">
        <p className="eyebrow">Kommt bald</p>
        <p>{text}</p>
        <div className="row">
          <Link to="/" className="btn btn-outline">
            <Icon name="back" />
            Zur Turnierübersicht
          </Link>
        </div>
      </div>
    </main>
  )
}

/** Vorläufige Turnierseite, bis die richtige Turnierseite gebaut ist. */
export function TournamentSoon({ live = false }: { live?: boolean }) {
  const { id = '' } = useParams()
  const t = useTournament(id)
  if (t === undefined) return <div className="page-loading">Lade Turnier …</div>
  if (t === null) return <ComingSoon title="Turnier nicht gefunden" text="Dieses Turnier gibt es nicht (mehr)." />
  return (
    <main className="page page-narrow">
      <div>
        <p className="eyebrow">{dateDe(t.date)}</p>
        <h1 className="page-title">{t.name}</h1>
      </div>
      <div className="card stack">
        <p className="eyebrow">Kommt im nächsten Schritt</p>
        <p>
          {live
            ? 'Hier entsteht die Live-Übersicht im Design von B1 · Paarung: die Spiele auf den Boards mit Spielerfotos und die Gruppentabellen.'
            : 'Hier entsteht die Turnierseite mit Spielplan, Gruppen, Turnierbaum und Statistiken.'}
        </p>
        <div className="row">
          <Link to="/" className="btn btn-outline">
            <Icon name="back" />
            Zur Turnierübersicht
          </Link>
        </div>
      </div>
    </main>
  )
}

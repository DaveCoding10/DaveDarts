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

/** Vorläufiger Spielbildschirm, bis die Punkte-Eingabe gebaut ist. */
export function MatchSoon() {
  const { id = '', mid = '' } = useParams()
  const t = useTournament(id)
  const plan = t?.plan.find((p) => p.id === mid)
  return (
    <main className="page page-narrow">
      <div>
        <p className="eyebrow">{t ? t.name : 'Spiel'}</p>
        <h1 className="page-title">{plan?.label ?? 'Spiel'}</h1>
      </div>
      <div className="card stack">
        <p className="eyebrow">Kommt in einem der nächsten Schritte</p>
        <p>Hier entsteht der Spielbildschirm: Spiel starten, Punkte pro Aufnahme eintragen, Checkout-Hilfe und Doppelquote.</p>
        <div className="row">
          <Link to={`/turnier/${id}`} className="btn btn-outline">
            <Icon name="back" />
            Zurück zum Turnier
          </Link>
        </div>
      </div>
    </main>
  )
}

/** Vorläufige Live-Übersicht, bis sie gebaut ist. */
export function TournamentSoon() {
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
        <p className="eyebrow">Live-Übersicht · kommt bald</p>
        <p>Hier entsteht die Live-Übersicht im Design von B1 · Paarung: die Spiele auf den Boards mit Spielerfotos und die Gruppentabellen – für den Fernseher.</p>
        <div className="row">
          <Link to={`/turnier/${id}`} className="btn btn-outline">
            <Icon name="back" />
            Zurück zum Turnier
          </Link>
        </div>
      </div>
    </main>
  )
}

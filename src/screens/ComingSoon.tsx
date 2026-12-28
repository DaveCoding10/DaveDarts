import { Link } from 'react-router-dom'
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

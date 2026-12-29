import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { TournamentView } from '../../domain/tournament'
import { dateDe } from '../../lib/format'
import { deleteFacts } from '../../lib/overview'
import { useStore } from '../../store/StoreContext'
import { Dialog } from '../../ui/Dialog'
import { Icon } from '../../ui/Icon'

const errText = (e: unknown) => {
  const msg = e instanceof Error ? e.message : String(e)
  return /permission/i.test(msg) ? 'Keine Berechtigung – bist du als Veranstalter angemeldet?' : `Das hat nicht geklappt: ${msg}`
}

/**
 * Sicherheitsabfrage vor dem Löschen. Für ein Turnier, das für die Statistik zählt,
 * gibt es als sanftere Möglichkeit „Nur aus der Statistik nehmen“.
 */
export function DeleteTournamentDialog({ tv, onClose, onTest }: { tv: TournamentView; onClose: () => void; onTest: () => void }) {
  const store = useStore()
  const navigate = useNavigate()
  const [busy, setBusy] = useState<'' | 'delete' | 'test'>('')
  const [error, setError] = useState('')
  const t = tv.t
  const facts = deleteFacts(tv)

  async function remove() {
    setBusy('delete')
    setError('')
    try {
      await store.deleteTournament(t.id)
      navigate('/', { replace: true, state: { toast: `„${t.name}“ ist gelöscht.` } })
    } catch (e) {
      setError(errText(e))
      setBusy('')
    }
  }

  async function makeTest() {
    setBusy('test')
    setError('')
    try {
      await store.saveTournament({ ...t, noStats: true })
      onTest()
    } catch (e) {
      setError(errText(e))
      setBusy('')
    }
  }

  return (
    <Dialog title="Turnier löschen?" sub={`${t.name} · ${dateDe(t.date, true)}`} onClose={onClose} className="dlg-delete" labelId="td-del-title">
      <div className="td-body">
        <ul className="td-facts">
          {facts.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
          <li className="td-final">Das lässt sich nicht rückgängig machen.</li>
        </ul>

        {facts.counted && (
          <div className="td-alt">
            <p>
              <strong>Nur zum Ausprobieren angelegt?</strong> Dann reicht es, das Turnier aus der Statistik zu nehmen. Es bleibt stehen, zählt aber nirgends mehr mit.
            </p>
            <button type="button" className="btn btn-outline btn-medium" onClick={makeTest} disabled={busy !== ''}>
              <Icon name="check" size={18} strokeWidth={2.5} />
              {busy === 'test' ? 'Speichert …' : 'Nur aus der Statistik nehmen'}
            </button>
          </div>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="td-foot">
          <button type="button" className="btn btn-outline btn-medium" onClick={onClose} data-autofocus>
            Abbrechen
          </button>
          <button type="button" className="btn btn-primary btn-medium is-danger" onClick={remove} disabled={busy !== ''}>
            <Icon name="trash" size={18} strokeWidth={2.5} />
            {busy === 'delete' ? 'Löscht …' : 'Endgültig löschen'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

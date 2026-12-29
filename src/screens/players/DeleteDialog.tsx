import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toSaved, type RosterEntry } from '../../lib/players'
import { useStore } from '../../store/StoreContext'
import { Dialog } from '../../ui/Dialog'
import { Icon } from '../../ui/Icon'
import { errorText } from './hooks'

/**
 * Spieler löschen. Wer noch nie mitgespielt hat, wird ganz gelöscht (mit Foto).
 * Wer schon in Turnieren steht, verschwindet aus der Spielerliste – die alten Turniere bleiben, wie sie sind.
 */
export function DeletePlayerDialog({ entry, tournaments, onClose }: { entry: RosterEntry; tournaments: number; onClose: () => void }) {
  const store = useStore()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const played = tournaments > 0

  async function remove() {
    setBusy(true)
    setError('')
    try {
      if (!played) {
        if (entry.saved) await store.deletePlayer(entry.id)
      } else await store.savePlayer(toSaved(entry, { hidden: true }))
      navigate('/spieler', { replace: true, state: { toast: `${entry.name} ist gelöscht.` } })
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  return (
    <Dialog title="Spieler löschen?" sub={entry.name} onClose={onClose} className="dlg-delete" labelId="pl-del-title">
      <div className="td-body">
        <ul className="td-facts">
          {played ? (
            <>
              <li>{entry.name} verschwindet aus der Spielerliste und steht bei neuen Turnieren nicht mehr zur Auswahl.</li>
              <li>
                Die Ergebnisse aus {tournaments === 1 ? 'einem Turnier' : `${tournaments} Turnieren`} bleiben dort und in der Statistik erhalten – sie gehören zum
                Turnier.
              </li>
              <li>Zurückholen geht über „Aus der Liste genommen“ auf der Spielerseite.</li>
            </>
          ) : (
            <>
              <li>{entry.name} hat noch in keinem Turnier gespielt und wird ganz gelöscht{entry.photo ? ' – mit Foto' : ''}.</li>
              <li className="td-final">Das lässt sich nicht rückgängig machen.</li>
            </>
          )}
        </ul>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="td-foot">
          <button type="button" className="btn btn-outline btn-medium" onClick={onClose} data-autofocus>
            Abbrechen
          </button>
          <button type="button" className="btn btn-primary btn-medium is-danger" onClick={remove} disabled={busy}>
            <Icon name="trash" size={18} strokeWidth={2.5} />
            {busy ? 'Löscht …' : 'Löschen'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

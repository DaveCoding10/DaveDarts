import { useState } from 'react'
import { Link } from 'react-router-dom'
import { average, doubleRate } from '../../domain/stats'
import { uid } from '../../domain/tournament'
import type { RosterPlayer } from '../../domain/types'
import { dateDe, fmt2, pct } from '../../lib/format'
import { loadWorkImage } from '../../lib/photo'
import { cleanName, findByName, toSaved, type PlayerSummary, type RosterEntry } from '../../lib/players'
import { useStore } from '../../store/StoreContext'
import { Segmented } from '../../ui/controls'
import { Icon } from '../../ui/Icon'
import { CropDialog } from './CropDialog'
import { errorText, useFilePick } from './hooks'
import { Dialog } from '../../ui/Dialog'
import { BigPhoto } from './shared'

const POTS = [
  { value: 1, label: 'Topf 1 · stärker' },
  { value: 2, label: 'Topf 2 · schwächer' },
  { value: 0, label: 'Ohne' },
]

/**
 * Profil eines Spielers (entry gesetzt) oder „Neuer Spieler“ (entry fehlt).
 * Änderungen werden erst mit „Speichern“ übernommen.
 */
export function PlayerDialog({
  entry,
  summary,
  roster,
  canEdit,
  onClose,
  onOpen,
}: {
  entry?: RosterEntry
  summary?: PlayerSummary
  roster: RosterEntry[]
  canEdit: boolean
  onClose: () => void
  /** zu einem anderen Profil wechseln (bei doppeltem Namen) */
  onOpen: (id: string) => void
}) {
  const store = useStore()
  const isNew = !entry
  const [name, setName] = useState(entry?.name ?? '')
  const [pot, setPot] = useState(entry?.pot ?? 0)
  const [photo, setPhoto] = useState(entry?.photo ?? '')
  const [work, setWork] = useState<HTMLCanvasElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)

  const clean = cleanName(name)
  const twin = clean ? findByName(roster, clean, entry?.id) : undefined
  const dirty = isNew || clean !== entry.name || pot !== entry.pot || photo !== (entry.photo ?? '')
  const canSave = canEdit && !!clean && !twin && dirty && !busy

  const pick = useFilePick(async (f) => {
    setError('')
    try {
      setWork(await loadWorkImage(f))
    } catch (e) {
      setError(errorText(e))
    }
  })
  const openPick = (camera: boolean) => pick.open(camera)

  async function recrop() {
    if (!photo) return
    try {
      setWork(await loadWorkImage(photo))
    } catch (e) {
      setError(errorText(e))
    }
  }

  async function save() {
    if (!canSave) return
    setBusy(true)
    setError('')
    try {
      const now = Date.now()
      const changes: Partial<RosterPlayer> = { name: clean, pot, photo: photo || undefined }
      const p: RosterPlayer = entry ? toSaved(entry, changes, now) : { id: 'p-' + uid(), name: clean, pot, ...(photo ? { photo } : {}), createdAt: now, updatedAt: now }
      await store.savePlayer(p)
      onClose()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  async function remove() {
    if (!entry) return
    setBusy(true)
    try {
      if (entry.saved && !summary?.tournaments) await store.deletePlayer(entry.id)
      else await store.savePlayer(toSaved(entry, { hidden: true }))
      onClose()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  async function restore(e: RosterEntry) {
    try {
      await store.savePlayer(toSaved(e, { hidden: false }))
      onOpen(e.id)
    } catch (err) {
      setError(errorText(err))
    }
  }

  const s = summary
  const since = s?.history.length ? s.history[s.history.length - 1] : undefined
  const sub = isNew
    ? 'Steht danach in jedem neuen Turnier zur Auswahl'
    : s?.tournaments
      ? `Dabei seit ${since?.name ?? ''} · ${s.tournaments} ${s.tournaments === 1 ? 'Turnier' : 'Turniere'}`
      : 'Noch in keinem Turnier'
  const wins = s?.history.filter((h) => h.win) ?? []
  const l = s?.line

  return (
    <>
      <Dialog title={isNew ? 'Neuer Spieler' : entry.name} sub={sub} onClose={onClose} className={isNew ? 'dlg-new' : 'dlg-profile'} labelId="pl-dlg-title">
        {pick.input}
        <form
          className="pd-body"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <div className="pd-photo">
            {isNew && !photo && canEdit ? (
              <button type="button" className="pl-photo is-missing is-add" onClick={() => openPick(true)}>
                <Icon name="cam" size={44} strokeWidth={1.6} />
                <span>Foto hinzufügen</span>
                <small>Hochformat, Kopf und Schultern</small>
              </button>
            ) : (
              <BigPhoto src={photo || undefined} />
            )}
            {canEdit && (
              <div className="pd-photo-btns">
                <button type="button" className="pd-icon is-gold" onClick={() => openPick(true)} aria-label="Foto aufnehmen" title="Foto aufnehmen">
                  <Icon name="cam" size={20} />
                </button>
                <button type="button" className="pd-icon" onClick={() => openPick(false)} aria-label="Foto aus Datei oder Galerie" title="Aus Datei oder Galerie">
                  <Icon name="image" size={19} />
                </button>
                <button type="button" className="pd-icon" onClick={recrop} disabled={!photo} aria-label="Zuschneiden" title="Zuschneiden">
                  <Icon name="crop" size={19} />
                </button>
                <button type="button" className="pd-icon" onClick={() => setPhoto('')} disabled={!photo} aria-label="Foto entfernen" title="Foto entfernen">
                  <Icon name="trash" size={19} />
                </button>
              </div>
            )}
            {isNew && <span className="pd-later">Geht auch später</span>}
          </div>

          <div className="pd-main">
            {canEdit ? (
              <label className="field">
                <span className="label">Name – so steht er überall</span>
                <input className="input pd-name" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Vorname" autoComplete="off" />
              </label>
            ) : null}

            {twin && (
              <div className="pd-twin" role="status">
                <Icon name="warn" size={20} />
                <div>
                  {twin.hidden ? (
                    <p>
                      <strong>{twin.name} war aus der Liste genommen.</strong> Wieder aufnehmen – mit allen alten Turnieren?
                    </p>
                  ) : (
                    <p>
                      <strong>{twin.name} gibt es schon.</strong> Dieselbe Person? Dann öffne einfach das vorhandene Profil. Sonst unterscheide die beiden, z. B. mit „{twin.name} K.“.
                    </p>
                  )}
                  <button type="button" className="btn btn-outline btn-mini" onClick={() => (twin.hidden ? restore(twin) : onOpen(twin.id))}>
                    <Icon name="chev" size={14} />
                    {twin.hidden ? 'Wieder aufnehmen' : 'Profil öffnen'}
                  </button>
                </div>
              </div>
            )}

            {!isNew && wins.length > 0 && (
              <div className="pd-win">
                <Icon name="trophy" size={26} />
                <span>
                  <strong>{wins.length === 1 ? `Turniersieg · ${wins[0].name}` : `${wins.length} Turniersiege`}</strong>
                  <small>{wins.map((w) => w.name).join(' · ')}</small>
                </span>
              </div>
            )}

            {canEdit ? (
              <div className="field">
                <span className="field-label-row">
                  <span className="label">Lostopf beim Auslosen</span>
                  <span className="field-note">Vorschlag – im Turnier änderbar</span>
                </span>
                <Segmented label="Lostopf" value={pot} onChange={setPot} options={POTS} />
              </div>
            ) : (
              pot > 0 && <p className="field-note">Lostopf {pot}</p>
            )}

            {!isNew && l && s.tournaments > 0 && (
              <div className="pd-stats">
                <Stat label="Ø gesamt" value={l.darts ? fmt2(average(l)) : '–'} sub={`${l.matches} ${l.matches === 1 ? 'Spiel' : 'Spiele'}`} />
                <Stat label="Höchstes Finish" value={l.highFinish ? String(l.highFinish) : '–'} />
                <Stat label="180er" value={String(l.t180)} />
                <Stat label="Doppelquote" value={l.doubleDarts ? pct(doubleRate(l)) : '–'} sub={l.doubleDarts ? `${l.checkouts} von ${l.doubleDarts}` : undefined} />
                <Stat label="Kürzestes Leg" value={l.bestLeg ? String(l.bestLeg) : '–'} sub={l.bestLeg ? 'Darts' : undefined} />
                <Stat label="Siege" value={`${l.won}:${l.lost}`} sub="Spiele gewonnen : verloren" />
              </div>
            )}

            {!isNew && s && s.history.length > 0 && (
              <div className="pd-hist">
                <h3 className="pl-h3">Turniere</h3>
                <ul>
                  {s.history.slice(0, 5).map((h) => (
                    <li key={h.tid}>
                      <span className="pd-hist-date">{dateDe(h.date)}</span>
                      <Link to={`/turnier/${h.tid}`} className="pd-hist-name">
                        {h.name}
                        {h.running && <span className="pl-live">Live</span>}
                      </Link>
                      <span className="pd-hist-mode">{h.team ? `Zweier${h.partner ? ` · mit ${h.partner}` : ''}` : 'Einzel'}</span>
                      <span className={h.win ? 'pd-hist-res is-win' : 'pd-hist-res'}>
                        {h.win && <Icon name="trophy" size={15} />}
                        {h.result}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}

            {canEdit && (
              <div className="pd-foot">
                {!isNew &&
                  (confirmRemove ? (
                    <span className="pd-remove">
                      <span>{summary?.tournaments ? 'Aus der Liste nehmen? Alte Turniere bleiben, wie sie sind.' : 'Wirklich löschen?'}</span>
                      <button type="button" className="btn btn-outline btn-mini is-danger" onClick={remove} disabled={busy}>
                        Ja, {summary?.tournaments ? 'rausnehmen' : 'löschen'}
                      </button>
                      <button type="button" className="btn btn-outline btn-mini" onClick={() => setConfirmRemove(false)}>
                        Nein
                      </button>
                    </span>
                  ) : (
                    <button type="button" className="pd-link" onClick={() => setConfirmRemove(true)}>
                      <Icon name="trash" size={15} />
                      {summary?.tournaments ? 'Aus der Liste nehmen' : 'Spieler löschen'}
                    </button>
                  ))}
                <span className="pd-foot-right">
                  <button type="button" className="btn btn-outline btn-medium" onClick={onClose}>
                    {dirty && !isNew ? 'Verwerfen' : 'Abbrechen'}
                  </button>
                  <button type="submit" className="btn btn-primary btn-medium" disabled={!canSave}>
                    <Icon name="check" size={18} strokeWidth={2.5} />
                    {busy ? 'Speichert …' : isNew ? 'Spieler anlegen' : 'Speichern'}
                  </button>
                </span>
              </div>
            )}
          </div>
        </form>
      </Dialog>
      {work && (
        <CropDialog
          source={work}
          name={clean || 'Neuer Spieler'}
          onCancel={() => setWork(null)}
          onDone={(p) => {
            setPhoto(p)
            setWork(null)
          }}
          onRetake={() => openPick(true)}
          onOtherFile={() => openPick(false)}
        />
      )}
    </>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="pd-stat">
      <span className="pd-stat-label">{label}</span>
      <span className="pd-stat-value">{value}</span>
      {sub && <span className="pd-stat-sub">{sub}</span>}
    </div>
  )
}

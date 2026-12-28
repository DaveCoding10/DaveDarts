import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { ID } from '../../domain/types'
import { loadWorkImage, RATIO, toPhoto, videoCrop } from '../../lib/photo'
import { toSaved, type RosterEntry } from '../../lib/players'
import { useWakeLock } from '../../lib/wakeLock'
import { useAuth, useStore } from '../../store/StoreContext'
import { Icon } from '../../ui/Icon'
import { PhotoImg } from '../../ui/photos'
import { CropDialog } from './CropDialog'
import { errorText, rosterProblem, useFilePick, useRoster, useToast } from './hooks'
import { PotBadge } from './shared'
import './players.css'

type Facing = 'environment' | 'user'
type CamStatus = 'starting' | 'on' | 'denied' | 'unavailable' | 'error'

/** Kamera des Geräts im Sucher. Wird beim Verlassen der Seite wieder freigegeben. */
function useCamera(facing: Facing, enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<CamStatus>('starting')
  useEffect(() => {
    if (!enabled) return
    let stream: MediaStream | null = null
    let cancelled = false
    const done = (s: CamStatus) => !cancelled && setStatus(s)
    if (!navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() => done('unavailable'))
      return
    }
    queueMicrotask(() => done('starting'))
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        const v = videoRef.current
        if (v) {
          v.srcObject = s
          v.play().catch(() => {})
        }
        done('on')
      })
      .catch((e: { name?: string }) => {
        const n = e?.name ?? ''
        done(n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'unavailable' : 'error')
      })
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [facing, enabled])
  return { videoRef, status }
}

/** Größe eines Elements, aktuell gehalten */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

export function PhotoStudio() {
  const { roster, error } = useRoster()
  const { canEdit, ready } = useAuth()
  useWakeLock(true)
  if (!roster || !ready) return <div className="page-loading">Lade …</div>
  if (!canEdit)
    return (
      <div className="ps-locked">
        <p>Fotos aufnehmen können nur angemeldete Veranstalter.</p>
        <Link to="/anmelden" className="btn btn-primary">
          Anmelden
        </Link>
        <Link to="/spieler" className="backlink">
          <Icon name="back" size={16} strokeWidth={2.5} />
          Zurück zu den Spielern
        </Link>
      </div>
    )
  return <Studio roster={roster} problem={rosterProblem(error)} />
}

function Studio({ roster, problem }: { roster: RosterEntry[]; problem: string }) {
  const store = useStore()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'missing' | 'all'>('missing')
  const [taken, setTaken] = useState<ID[]>([])
  const [skipped, setSkipped] = useState<ID[]>([])
  const [currentId, setCurrentId] = useState<ID | null>(() => params.get('id'))
  const [facing, setFacing] = useState<Facing>('environment')
  const [zoom, setZoom] = useState(1)
  const [flash, setFlash] = useState(false)
  const [work, setWork] = useState<HTMLCanvasElement | null>(null)
  const [toast, showToast] = useToast()
  const cam = useCamera(facing, true)
  const [finderRef, finder] = useSize<HTMLDivElement>()

  const visible = roster.filter((e) => !e.hidden)
  const pending = (e: RosterEntry) => !e.photo && !taken.includes(e.id)
  const base = mode === 'missing' ? visible.filter((e) => !e.photo || taken.includes(e.id) || e.id === currentId) : visible
  // Übersprungene kommen am Ende nochmal dran
  const queue = [...base.filter((e) => !skipped.includes(e.id)), ...skipped.map((id) => base.find((e) => e.id === id)).filter((e): e is RosterEntry => !!e)]

  const nextOf = (afterId: ID | null, also: ID[] = []) => {
    const open = queue.filter((e) => e.id !== afterId && !e.photo && !taken.includes(e.id) && !also.includes(e.id))
    return open.find((e) => !skipped.includes(e.id)) ?? open[0] ?? null
  }

  const current = (currentId ? visible.find((e) => e.id === currentId) : undefined) ?? nextOf(null)
  const next = current ? nextOf(current.id) : null
  const withPhoto = visible.filter((e) => e.photo).length
  const openCount = visible.filter(pending).length

  // Rahmen im Sucher: 4 : 5, so groß wie möglich
  const fh = Math.max(0, Math.min(finder.h * 0.8, (finder.w * 0.9) / RATIO))
  const frame = { w: Math.round(fh * RATIO), h: Math.round(fh) }

  async function save(e: RosterEntry, photo: string) {
    setTaken((t) => [...t.filter((id) => id !== e.id), e.id])
    setSkipped((s) => s.filter((id) => id !== e.id))
    setCurrentId(nextOf(e.id, [e.id])?.id ?? null)
    try {
      await store.savePlayer(toSaved(e, { photo }))
      showToast(`Foto von ${e.name} gespeichert`)
    } catch (err) {
      setTaken((t) => t.filter((id) => id !== e.id))
      setCurrentId(e.id)
      showToast(errorText(err))
    }
  }

  function shoot() {
    const v = cam.videoRef.current
    if (!current || !v || cam.status !== 'on' || !v.videoWidth || !frame.w) return
    const box = videoCrop(v.videoWidth, v.videoHeight, finder.w, finder.h, frame, zoom)
    const photo = toPhoto(v, box, facing === 'user')
    setFlash(true)
    window.setTimeout(() => setFlash(false), 260)
    save(current, photo)
  }

  function skip() {
    if (!current) return
    setSkipped((s) => [...s.filter((id) => id !== current.id), current.id])
    setCurrentId(nextOf(current.id)?.id ?? null)
  }

  const pick = useFilePick(async (f) => {
    try {
      setWork(await loadWorkImage(f))
    } catch (e) {
      showToast(errorText(e))
    }
  })

  // Leertaste löst aus
  const shootRef = useRef(shoot)
  useEffect(() => {
    shootRef.current = shoot
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.code !== 'Space' || work || t?.closest('input, select, textarea, button, a')) return
      e.preventDefault()
      shootRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [work])

  const recent = taken
    .slice(-2)
    .reverse()
    .map((id) => roster.find((e) => e.id === id))
    .filter((e): e is RosterEntry => !!e && !!e.photo)
  const last = recent[0]

  return (
    <div className="ps">
      <header className="ps-head">
        <div className="ps-head-left">
          <Link to="/spieler" className="ps-close" aria-label="Schließen – zurück zu den Spielern">
            <Icon name="close" size={20} strokeWidth={2.5} />
          </Link>
          <h1 className="ps-title">Fotos aufnehmen</h1>
          <span className="ps-sub">Reihum alle ohne Foto – jedes Bild ist sofort auf allen Geräten</span>
        </div>
        <div className="ps-progress" aria-label={`${withPhoto} von ${visible.length} mit Foto`}>
          <span>
            <strong>
              {withPhoto} von {visible.length}
            </strong>{' '}
            mit Foto
          </span>
          <span className="ps-bar">
            <span style={{ width: `${visible.length ? (100 * withPhoto) / visible.length : 0}%` }} />
          </span>
        </div>
      </header>

      {problem && (
        <p className="pl-problem ps-problem" role="alert">
          <Icon name="warn" size={18} />
          {problem}
        </p>
      )}

      <div className="ps-body">
        <aside className="ps-queue" aria-label="Reihenfolge">
          <div className="chips" role="group" aria-label="Anzeigen">
            <button type="button" className={mode === 'missing' ? 'chip is-on' : 'chip'} aria-pressed={mode === 'missing'} onClick={() => setMode('missing')}>
              Ohne Foto <span className="chip-count">{openCount}</span>
            </button>
            <button type="button" className={mode === 'all' ? 'chip is-on' : 'chip'} aria-pressed={mode === 'all'} onClick={() => setMode('all')}>
              Alle <span className="chip-count">{visible.length}</span>
            </button>
          </div>
          <ul className="ps-list">
            {queue.map((e) => {
              const now = current?.id === e.id
              const done = taken.includes(e.id) || (mode === 'all' && !!e.photo)
              const cls = ['ps-row', now ? 'is-now' : '', done && !now ? 'is-done' : ''].filter(Boolean).join(' ')
              return (
                <li key={e.id}>
                  <button type="button" className={cls} aria-current={now ? 'true' : undefined} onClick={() => setCurrentId(e.id)}>
                    <span className={e.photo ? 'ps-face' : 'ps-face is-missing'}>{e.photo ? <PhotoImg src={e.photo} className="avatar-img" /> : <Icon name="cam" size={16} />}</span>
                    <span className="ps-row-name">{e.name}</span>
                    {now ? (
                      <span className="ps-now">Jetzt</span>
                    ) : done ? (
                      <Icon name="check" size={18} strokeWidth={3} className="ps-check" />
                    ) : next?.id === e.id ? (
                      <span className="ps-next">als Nächstes</span>
                    ) : skipped.includes(e.id) ? (
                      <span className="ps-next">übersprungen</span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="ps-hint">Nach dem Auslösen geht es automatisch mit dem Nächsten weiter. Wer gerade nicht da ist: überspringen – kommt am Ende nochmal dran.</p>
        </aside>

        <section className="ps-center" aria-label="Kamera">
          <div ref={finderRef} className={flash ? 'ps-finder is-flash' : 'ps-finder'}>
            <video
              ref={cam.videoRef}
              className={facing === 'user' ? 'ps-video is-mirror' : 'ps-video'}
              style={{ transform: `scale(${facing === 'user' ? -zoom : zoom}, ${zoom})` }}
              playsInline
              muted
              autoPlay
              hidden={cam.status !== 'on'}
            />
            {cam.status === 'on' && current && frame.w > 0 && (
              <span className="ps-frame" style={{ width: frame.w, height: frame.h }} aria-hidden="true">
                <span className="ps-guide" />
                <span className="ps-corner is-tl" />
                <span className="ps-corner is-tr" />
                <span className="ps-corner is-bl" />
                <span className="ps-corner is-br" />
                <span className="ps-tip">Kopf in den Kreis · Schultern sichtbar · Hintergrund egal</span>
              </span>
            )}
            {!current ? (
              <div className="ps-msg">
                <Icon name="check" size={40} strokeWidth={2.5} />
                <strong>Geschafft – alle haben ein Foto.</strong>
                <span>Auf „Alle“ tippen, um jemanden neu aufzunehmen.</span>
                <Link to="/spieler" className="btn btn-primary btn-medium">
                  Zur Spielerliste
                </Link>
              </div>
            ) : cam.status !== 'on' ? (
              <div className="ps-msg">
                <Icon name="cam" size={40} strokeWidth={1.6} />
                <strong>{CAM_TEXT[cam.status].title}</strong>
                <span>{CAM_TEXT[cam.status].text}</span>
                {cam.status !== 'starting' && (
                  <button type="button" className="btn btn-primary btn-medium" onClick={() => pick.open(true)}>
                    <Icon name="cam" size={18} />
                    Mit der Kamera-App
                  </button>
                )}
              </div>
            ) : null}
            {current && (
              <div className="ps-who">
                <span className="ps-who-tag">{current.name}</span>
                <PotBadge pot={current.pot} />
                {current.photo && <span className="ps-who-note">hat schon ein Foto – wird ersetzt</span>}
              </div>
            )}
            {cam.status === 'on' && current && (
              <div className="ps-cam-tools">
                <span className="seg seg-small ps-zoom" role="radiogroup" aria-label="Zoom">
                  {[1, 2].map((z) => (
                    <button key={z} type="button" role="radio" aria-checked={zoom === z} className={zoom === z ? 'seg-opt is-on' : 'seg-opt'} onClick={() => setZoom(z)}>
                      {z}×
                    </button>
                  ))}
                </span>
                <button type="button" className="ps-flip" aria-label="Kamera wechseln" title="Kamera wechseln" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}>
                  <Icon name="flip" size={20} />
                </button>
              </div>
            )}
          </div>
          <div className="ps-controls">
            <button type="button" className="btn btn-outline btn-medium" onClick={() => pick.open(false)} disabled={!current}>
              <Icon name="image" size={18} />
              Aus Galerie
            </button>
            <button type="button" className="ps-shutter" aria-label={current ? `Foto von ${current.name} aufnehmen` : 'Auslösen'} onClick={shoot} disabled={!current || cam.status !== 'on'}>
              <span />
            </button>
            <button type="button" className="btn btn-outline btn-medium" onClick={skip} disabled={!current || !next}>
              <Icon name="skip" size={18} />
              Überspringen
            </button>
          </div>
        </section>

        <aside className="ps-side" aria-label="Zuletzt aufgenommen">
          <h2 className="pl-h3">Zuletzt aufgenommen</h2>
          {recent.length ? (
            <>
              <div className="ps-recent">
                {recent.map((e) => (
                  <span key={e.id} className="ps-recent-item">
                    <span className="ps-thumb">
                      <PhotoImg src={e.photo!} />
                    </span>
                    <span>{e.name}</span>
                  </span>
                ))}
              </div>
              {last && (
                <button type="button" className="ps-again" onClick={() => setCurrentId(last.id)}>
                  <Icon name="undo" size={14} />
                  {last.name} nochmal aufnehmen
                </button>
              )}
              <h2 className="pl-h3 ps-h-gap">So erscheint es</h2>
              <span className="ps-pv-label">Live-Übersicht &amp; Spiel</span>
              <div className="ps-pv">
                <div className="ps-pv-photos">
                  {recent.map((e, i) => (
                    <span key={e.id} className={i === 0 ? 'ps-pv-ph is-active' : 'ps-pv-ph'}>
                      <span className="ps-pv-frame">
                        <PhotoImg src={e.photo!} />
                        {i === 0 && <span className="ps-pv-badge">Am Wurf</span>}
                      </span>
                      <span className="ps-pv-name">{e.name}</span>
                    </span>
                  ))}
                </div>
                <div className="ps-pv-score">
                  <span>1</span>
                  <span>141</span>
                </div>
              </div>
              <span className="ps-pv-label">Tabellen</span>
              <div className="ps-pv-row">
                <span className="ps-pv-rank">1</span>
                <span className="avatars">
                  {recent.map((e, i) => (
                    <span key={e.id} className="avatar" style={{ width: 24, height: 24, marginLeft: i ? -8 : undefined }}>
                      <PhotoImg src={e.photo!} className="avatar-img" />
                    </span>
                  ))}
                </span>
                <span>{recent.map((e) => e.name).join(' & ')}</span>
              </div>
            </>
          ) : (
            <p className="ps-hint">Nach dem ersten Foto siehst du hier, wie es auf dem Fernseher und in den Tabellen aussieht.</p>
          )}
        </aside>
      </div>

      {pick.input}
      {work && current && (
        <CropDialog
          source={work}
          name={current.name}
          onCancel={() => setWork(null)}
          onDone={(photo) => {
            setWork(null)
            save(current, photo)
          }}
          onOtherFile={() => pick.open(false)}
        />
      )}
      {toast && (
        <div className="ps-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}

const CAM_TEXT: Record<Exclude<CamStatus, 'on'>, { title: string; text: string }> = {
  starting: { title: 'Kamera startet …', text: 'Falls gefragt wird: Zugriff auf die Kamera erlauben.' },
  denied: {
    title: 'Kein Zugriff auf die Kamera',
    text: 'Erlaube ihn in den Einstellungen (iPad: Einstellungen → Safari → Kamera) und lade die Seite neu – oder nimm das Foto mit der Kamera-App auf.',
  },
  unavailable: { title: 'Keine Kamera gefunden', text: 'Nimm das Foto mit der Kamera-App auf oder wähle eins aus der Galerie.' },
  error: { title: 'Die Kamera lässt sich nicht starten', text: 'Vielleicht nutzt sie gerade eine andere App. Alternativ: Foto mit der Kamera-App oder aus der Galerie.' },
}

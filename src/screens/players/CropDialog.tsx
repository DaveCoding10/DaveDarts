import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { clampCrop, cropBox, drawBox, MAX_ZOOM, rotated, startCrop, toPhoto, type Crop, type Rotation } from '../../lib/photo'
import { Icon } from '../../ui/Icon'
import { Dialog } from '../../ui/Dialog'

/**
 * Foto zuschneiden: Rahmen im Format 4 : 5 verschieben (ziehen oder Pfeiltasten),
 * vergrößern (Regler, zwei Finger, Mausrad), in 90°-Schritten drehen.
 */
export function CropDialog({
  source,
  name,
  onCancel,
  onDone,
  onRetake,
  onOtherFile,
}: {
  source: HTMLCanvasElement
  name: string
  onCancel: () => void
  onDone: (photo: string) => void
  onRetake?: () => void
  onOtherFile?: () => void
}) {
  const [crop, setCrop] = useState<Crop>(startCrop)
  const img = useMemo(() => rotated(source, crop.rot), [source, crop.rot])
  const W = img.width
  const H = img.height
  const box = cropBox(source.width, source.height, crop)

  const stageRef = useRef<HTMLCanvasElement>(null)
  const bigRef = useRef<HTMLCanvasElement>(null)
  const smallRef = useRef<HTMLCanvasElement>(null)
  const roundRef = useRef<HTMLCanvasElement>(null)

  // ganzes Bild einmal pro Drehung zeichnen
  useEffect(() => {
    const c = stageRef.current
    if (!c) return
    c.width = W
    c.height = H
    c.getContext('2d')!.drawImage(img, 0, 0)
  }, [img, W, H])

  // Vorschauen bei jeder Änderung
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      for (const c of [bigRef.current, smallRef.current, roundRef.current]) {
        if (!c) continue
        const ctx = c.getContext('2d')!
        ctx.clearRect(0, 0, c.width, c.height)
        if (c === roundRef.current) {
          // runder Ausschnitt wie in den Tabellen: oberer Teil des Fotos
          const sq = { x: box.x, y: box.y + box.h * 0.06, w: box.w, h: box.w }
          drawBox(ctx, img, sq, c.width, c.height)
        } else drawBox(ctx, img, box, c.width, c.height)
      }
    })
    return () => cancelAnimationFrame(id)
  }, [img, box.x, box.y, box.w, box.h]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (next: Partial<Crop>) => setCrop((c) => clampCrop(source.width, source.height, { ...c, ...next }))

  // Ziehen und Zoomen mit Fingern
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ dist: number; zoom: number } | null>(null)
  const scale = () => {
    const r = stageRef.current?.getBoundingClientRect()
    return r && r.width ? r.width / W : 1
  }
  function down(e: RPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: crop.zoom }
    }
  }
  function move(e: RPointerEvent<HTMLDivElement>) {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      update({ zoom: (pinch.current.zoom * d) / Math.max(1, pinch.current.dist) })
      return
    }
    const s = scale()
    const dx = (e.clientX - prev.x) / s / W
    const dy = (e.clientY - prev.y) / s / H
    setCrop((c) => clampCrop(source.width, source.height, { ...c, cx: c.cx + dx, cy: c.cy + dy }))
  }
  function up(e: RPointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }

  const rotate = () => setCrop((c) => clampCrop(source.width, source.height, { ...startCrop(), zoom: c.zoom, rot: ((c.rot + 90) % 360) as Rotation }))

  return (
    <Dialog title="Foto zuschneiden" sub={`${name} · Rahmen verschieben, mit zwei Fingern zoomen`} onClose={onCancel} className="dlg-crop" labelId="crop-title">
      <div className="crop-body">
        <div className="crop-left">
          <div
            className="crop-stage"
            tabIndex={0}
            role="group"
            aria-label="Ausschnitt – mit den Pfeiltasten verschieben, mit Plus und Minus zoomen"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onWheel={(e) => update({ zoom: crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) })}
            onKeyDown={(e) => {
              const step = 0.02
              const keys: Record<string, Partial<Crop>> = {
                ArrowLeft: { cx: crop.cx - step },
                ArrowRight: { cx: crop.cx + step },
                ArrowUp: { cy: crop.cy - step },
                ArrowDown: { cy: crop.cy + step },
                '+': { zoom: crop.zoom * 1.1 },
                '=': { zoom: crop.zoom * 1.1 },
                '-': { zoom: crop.zoom / 1.1 },
              }
              if (keys[e.key]) {
                e.preventDefault()
                update(keys[e.key])
              }
            }}
          >
            <canvas ref={stageRef} className="crop-img" />
            <span
              className="crop-frame"
              style={{ left: `${(box.x / W) * 100}%`, top: `${(box.y / H) * 100}%`, width: `${(box.w / W) * 100}%`, height: `${(box.h / H) * 100}%` }}
              aria-hidden="true"
            >
              <span className="crop-grid" />
              <span className="crop-handle is-tl" />
              <span className="crop-handle is-tr" />
              <span className="crop-handle is-bl" />
              <span className="crop-handle is-br" />
            </span>
          </div>
          <div className="crop-tools">
            <Icon name="minus" size={16} strokeWidth={2.5} />
            <input
              className="crop-zoom"
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={crop.zoom}
              aria-label="Vergrößern"
              onChange={(e) => update({ zoom: Number(e.target.value) })}
            />
            <Icon name="plus" size={16} strokeWidth={2.5} />
            <span className="crop-sep" aria-hidden="true" />
            <button type="button" className="btn btn-outline btn-mini" onClick={rotate}>
              <Icon name="rotate" size={16} />
              Drehen
            </button>
          </div>
        </div>
        <div className="crop-right">
          <h3 className="pl-h3">Vorschau</h3>
          <div className="crop-previews">
            <span className="crop-pv">
              <canvas ref={bigRef} width={256} height={320} className="crop-pv-big" />
              <span className="crop-pv-name">{name}</span>
              <span className="crop-pv-note">Fernseher &amp; Spiel</span>
            </span>
            <span className="crop-pv">
              <canvas ref={smallRef} width={128} height={160} className="crop-pv-small" />
              <span className="crop-pv-note">Auslosung</span>
            </span>
            <span className="crop-pv">
              <canvas ref={roundRef} width={80} height={80} className="crop-pv-round" />
              <span className="crop-pv-note">Tabellen</span>
            </span>
          </div>
          <p className="crop-note">
            <Icon name="check" size={16} strokeWidth={2.5} />
            Gespeichert wird nur der Ausschnitt, verkleinert auf 480 × 600 Pixel – rund 50 KB. So lädt die Live-Übersicht auch im WLAN der Party schnell.
          </p>
          <div className="crop-actions">
            <button type="button" className="btn btn-primary btn-big" data-autofocus onClick={() => onDone(toPhoto(img, box))}>
              <Icon name="check" size={20} strokeWidth={2.5} />
              Foto übernehmen
            </button>
            {(onRetake || onOtherFile) && (
              <div className="crop-alt">
                {onRetake && (
                  <button type="button" className="btn btn-outline btn-medium" onClick={onRetake}>
                    <Icon name="cam" size={17} />
                    Neu aufnehmen
                  </button>
                )}
                {onOtherFile && (
                  <button type="button" className="btn btn-outline btn-medium" onClick={onOtherFile}>
                    <Icon name="image" size={17} />
                    Andere Datei
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}

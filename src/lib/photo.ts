/**
 * Spielerfotos: Hochformat 4 : 5, gespeichert als kleines JPEG direkt beim Spieler.
 * 480 × 600 Pixel reichen auch für das große Siegerbild auf dem Fernseher.
 */
export const PHOTO_W = 480
export const PHOTO_H = 600
export const RATIO = PHOTO_W / PHOTO_H
/** größte Kantenlänge, auf die ein gewähltes Bild zum Bearbeiten verkleinert wird */
const WORK_MAX = 1600

export type Rotation = 0 | 90 | 180 | 270

/** Ausschnitt: zoom ≥ 1, Mittelpunkt (cx, cy) als Anteil der (gedrehten) Bildbreite/-höhe */
export interface Crop {
  zoom: number
  cx: number
  cy: number
  rot: Rotation
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const MAX_ZOOM = 4
export const startCrop = (): Crop => ({ zoom: 1, cx: 0.5, cy: 0.42, rot: 0 })

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Bildgröße nach dem Drehen */
export const rotatedSize = (w: number, h: number, rot: Rotation): [number, number] => (rot % 180 ? [h, w] : [w, h])

/** Der 4:5-Ausschnitt in Pixeln des gedrehten Bildes – bleibt immer ganz im Bild. */
export function cropBox(w: number, h: number, c: Crop): Box {
  const [W, H] = rotatedSize(w, h, c.rot)
  const zoom = clamp(c.zoom, 1, MAX_ZOOM)
  const bw = Math.min(W, H * RATIO) / zoom
  const bh = bw / RATIO
  const x = clamp(c.cx * W - bw / 2, 0, W - bw)
  const y = clamp(c.cy * H - bh / 2, 0, H - bh)
  return { x, y, w: bw, h: bh }
}

/** Mittelpunkt so begrenzen, dass der Ausschnitt im Bild bleibt (für flüssiges Ziehen). */
export function clampCrop(w: number, h: number, c: Crop): Crop {
  const [W, H] = rotatedSize(w, h, c.rot)
  const b = cropBox(w, h, c)
  return { ...c, zoom: clamp(c.zoom, 1, MAX_ZOOM), cx: (b.x + b.w / 2) / W, cy: (b.y + b.h / 2) / H }
}

/**
 * Welcher Teil des Kamerabilds im Rahmen des Suchers liegt.
 * Das Video füllt den Sucher (object-fit: cover) und ist um `zoom` vergrößert;
 * der Rahmen liegt in der Mitte.
 */
export function videoCrop(vw: number, vh: number, cw: number, ch: number, frame: { w: number; h: number }, zoom = 1): Box {
  const s = Math.max(cw / vw, ch / vh) * zoom
  const w = frame.w / s
  const h = frame.h / s
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h }
}

// ---------------------------------------------------------------------------
// Im Browser

/** Lädt eine Bilddatei und verkleinert sie zum Bearbeiten (Ausrichtung aus dem Foto wird beachtet). */
export async function loadWorkImage(source: Blob | string): Promise<HTMLCanvasElement> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode().catch(() => {
      throw new Error('Das Bild lässt sich nicht öffnen. Bitte ein Foto als JPG, PNG oder HEIC wählen.')
    })
    const scale = Math.min(1, WORK_MAX / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * scale))
    c.height = Math.max(1, Math.round(img.naturalHeight * scale))
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url)
  }
}

/** Zeichnet das gedrehte Bild (ganz) in ein neues Canvas. */
export function rotated(src: HTMLCanvasElement, rot: Rotation): HTMLCanvasElement {
  if (!rot) return src
  const [W, H] = rotatedSize(src.width, src.height, rot)
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.translate(W / 2, H / 2)
  ctx.rotate((rot * Math.PI) / 180)
  ctx.drawImage(src, -src.width / 2, -src.height / 2)
  return c
}

/** Zeichnet einen Ausschnitt in ein Canvas der Größe w × h (optional gespiegelt). */
export function drawBox(ctx: CanvasRenderingContext2D, src: CanvasImageSource, b: Box, w: number, h: number, mirror = false) {
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  if (mirror) {
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, w, h)
  ctx.restore()
}

/** Ausschnitt als fertiges Spielerfoto (JPEG, data:-URL). */
export function toPhoto(src: CanvasImageSource, b: Box, mirror = false): string {
  const c = document.createElement('canvas')
  c.width = PHOTO_W
  c.height = PHOTO_H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#0f1f40'
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H)
  drawBox(ctx, src, b, PHOTO_W, PHOTO_H, mirror)
  // so klein wie nötig: meist 40–70 KB
  for (const q of [0.82, 0.72, 0.6]) {
    const url = c.toDataURL('image/jpeg', q)
    if (url.length < 120_000) return url
  }
  return c.toDataURL('image/jpeg', 0.5)
}

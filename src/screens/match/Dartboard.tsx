import type { Dart } from '../../domain/darts'

/** Reihenfolge der Zahlen im Uhrzeigersinn, oben beginnend */
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]

const SIZE = 400
const C = SIZE / 2
const R = 168
/**
 * Ringe von außen nach innen (Anteil am Radius des Doppelrings). Doppel- und Dreifachring
 * sind breiter als auf der echten Scheibe, damit man sie mit dem Finger trifft.
 */
const RINGS: { kind: 'D' | 'S' | 'T'; from: number; to: number }[] = [
  { kind: 'D', from: 0.85, to: 1 },
  { kind: 'S', from: 0.64, to: 0.85 },
  { kind: 'T', from: 0.49, to: 0.64 },
  { kind: 'S', from: 0.17, to: 0.49 },
]
const OUTER_BULL = 0.17
const BULL = 0.08

const point = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const
}

function segment(r0: number, r1: number, a0: number, a1: number): string {
  const [x0, y0] = point(r1, a0)
  const [x1, y1] = point(r1, a1)
  const [x2, y2] = point(r0, a1)
  const [x3, y3] = point(r0, a0)
  const f = (n: number) => n.toFixed(1)
  return `M${f(x0)} ${f(y0)}A${f(r1)} ${f(r1)} 0 0 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${f(r0)} ${f(r0)} 0 0 0 ${f(x3)} ${f(y3)}Z`
}

const NAMES = { S: 'Single', D: 'Doppel', T: 'Triple' } as const

interface Seg {
  dart: Dart
  d: string
  cls: string
  label: string
  /** Mitte des Feldes für die Markierung eines Treffers */
  mark: readonly [number, number]
}

const SEGMENTS: Seg[] = ORDER.flatMap((n, i) => {
  const a0 = -90 - 9 + i * 18
  const a1 = a0 + 18
  return RINGS.map(({ kind, from, to }) => ({
    dart: `${kind}${n}`,
    d: segment(from * R, to * R, a0, a1),
    cls: `db-seg db-${kind === 'S' ? 's' : 'x'}${i % 2 ? ' db-odd' : ''}`,
    label: `${NAMES[kind]} ${n}`,
    mark: point(((from + to) / 2) * R, a0 + 9),
  }))
})

const LABELS = ORDER.map((n, i) => ({ n, at: point(R + 17, -90 + i * 18) }))

/** Dartscheibe zum Antippen für die Eingabe einzelner Darts */
export function Dartboard({ hits, onDart, disabled = false }: { hits: Dart[]; onDart: (d: Dart) => void; disabled?: boolean }) {
  const pick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (disabled) return
    const el = (e.target as Element).closest('[data-dart]')
    const d = el?.getAttribute('data-dart')
    if (d) onDart(d)
  }
  const marks = hits
    .map((h, i) => {
      if (h === 'M') return null
      if (h === 'S25' || h === 'D25') return { i, at: point(h === 'D25' ? 0 : ((BULL + OUTER_BULL) / 2) * R, -90) }
      const seg = SEGMENTS.find((s) => s.dart === h)
      return seg ? { i, at: seg.mark } : null
    })
    .filter((x) => x !== null)

  return (
    <svg className={disabled ? 'dboard is-disabled' : 'dboard'} viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="Dartscheibe: Feld antippen" onClick={pick}>
      <circle cx={C} cy={C} r={R + 30} className="db-rim" />
      {SEGMENTS.map((s, i) => (
        <path key={i} d={s.d} className={hits.includes(s.dart) ? `${s.cls} is-hit` : s.cls} data-dart={s.dart} role="button" aria-label={s.label} />
      ))}
      <circle cx={C} cy={C} r={OUTER_BULL * R} className={hits.includes('S25') ? 'db-seg db-x db-odd is-hit' : 'db-seg db-x db-odd'} data-dart="S25" role="button" aria-label="25" />
      <circle cx={C} cy={C} r={BULL * R} className={hits.includes('D25') ? 'db-seg db-x is-hit' : 'db-seg db-x'} data-dart="D25" role="button" aria-label="Bull" />
      {LABELS.map(({ n, at }) => (
        <text key={n} x={at[0]} y={at[1]} className="db-num" textAnchor="middle" dominantBaseline="central">
          {n}
        </text>
      ))}
      {marks.map((m) => (
        <circle key={m.i} cx={m.at[0]} cy={m.at[1]} r={8} className={m.i === hits.length - 1 ? 'db-mark is-last' : 'db-mark'} />
      ))}
    </svg>
  )
}

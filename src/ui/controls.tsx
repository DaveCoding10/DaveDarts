import { Icon } from './Icon'

/** Auswahl aus wenigen Möglichkeiten (z. B. 301 | 501 | 701). */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  size = 'normal',
}: {
  label: string
  value: T
  options: { value: T; label: string; disabled?: boolean }[]
  onChange: (v: T) => void
  size?: 'normal' | 'small'
}) {
  return (
    <div className={size === 'small' ? 'seg seg-small' : 'seg'} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'seg-opt is-on' : 'seg-opt'}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Zahl mit Minus- und Plus-Knopf. */
export function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number) => void
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="stepper-btn" aria-label={`${label} verringern`} disabled={value - step < min} onClick={() => onChange(value - step)}>
        <Icon name="minus" size={16} />
      </button>
      <output className="stepper-value" aria-live="polite">
        {value}
        {unit && <span className="stepper-unit"> {unit}</span>}
      </output>
      <button type="button" className="stepper-btn" aria-label={`${label} erhöhen`} disabled={value + step > max} onClick={() => onChange(value + step)}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  )
}

/** Ein/Aus-Schalter. */
export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={checked ? 'switch is-on' : 'switch'} onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  )
}

/** Zeile mit Beschriftung links und Bedienelement rechts. */
export function ControlRow({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="ctl-row">
      <span className="ctl-text">
        <span className="ctl-label">{label}</span>
        {note && <span className="ctl-note">{note}</span>}
      </span>
      {children}
    </div>
  )
}

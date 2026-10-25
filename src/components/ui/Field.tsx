import { useId } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import Icon from './Icon'
import './field.css'

/**
 * What a control needs from its Field so the label, the hint and the inline
 * error all reach assistive tech. Spread it onto the control:
 *
 *   <Field label="Brand" required error={errors.brand}>
 *     {(control) => <input {...control} value={brand} onChange={...} />}
 *   </Field>
 *
 * Only the attributes that apply are present — a valid, optional control gets
 * just `id`, so nothing announces "invalid" or "required" that is not true.
 */
export interface FieldControlProps {
  id: string
  'aria-invalid'?: true
  'aria-describedby'?: string
  'aria-required'?: true
}

export interface FieldProps {
  label: ReactNode
  /** Adds the visible asterisk and `aria-required` on the control. */
  required?: boolean
  /** Inline validation message (Law 12). Rendered with an icon, role="alert". */
  error?: string | null | undefined
  /** Helper text. Stays visible beside an error — the format is what fixes it. */
  hint?: ReactNode
  /**
   * The control's id. Pass a stable one when something else looks the control
   * up by id (`focusRecordField` focuses `record-<key>`); the message ids are
   * derived from it as `${id}-error` and `${id}-hint`.
   */
  id?: string
  /** `inline` puts a checkbox/switch before its label on one row. */
  orientation?: 'vertical' | 'inline'
  /**
   * A caption over several controls or a non-input (a toggle, a chip row).
   * Renders `role="group"` named by the caption instead of a `<label>`: a label
   * forwards its click to the first labelable descendant, so a hidden file input
   * inside one opens the picker twice.
   */
  group?: boolean
  /** Dense forms (AddBundle) use the 11–13px caption and a 5px gap. */
  compact?: boolean
  /** Right-aligned beside the caption — e.g. a "12 / 1000" counter. */
  labelAside?: ReactNode
  className?: string
  style?: CSSProperties
  /** A function receives the ARIA wiring; plain children must set their own `id`. */
  children: ReactNode | ((control: FieldControlProps) => ReactNode)
}

/**
 * Label + control + hint + inline error as one unit.
 *
 * The message sits beside the label and control, never inside the `<label>`:
 * the old hand-wired pattern nested the error in the label, so a screen reader
 * announced "Brand *, Brand is required" as the control's NAME rather than its
 * description.
 *
 * Layout and type come from the app's inline-style + CSS-variable system. The
 * control's own look (height, border, background) stays with the caller — the
 * `record-field` class on record forms, `controlBase` on AddBundle.
 */
export function Field({
  label,
  required = false,
  error,
  hint,
  id,
  orientation = 'vertical',
  group = false,
  compact = false,
  labelAside,
  className,
  style,
  children,
}: FieldProps) {
  const generatedId = useId()
  const baseId = id ?? generatedId
  const labelId = `${baseId}-label`
  const errorId = `${baseId}-error`
  const hintId = `${baseId}-hint`
  const inline = orientation === 'inline'

  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ')

  const control: FieldControlProps = {
    id: baseId,
    ...(error ? { 'aria-invalid': true as const } : {}),
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(required ? { 'aria-required': true as const } : {}),
  }

  const captionStyle: CSSProperties = inline
    ? { fontSize: 'var(--t-meta)', color: 'var(--text)' }
    : { fontSize: compact ? 'var(--t-th)' : 'var(--t-meta)', fontWeight: 600, color: 'var(--text2)' }

  const captionContent = (
    <>
      {label}
      {required && (
        <span aria-hidden="true" style={{ color: 'var(--danger-text)', marginLeft: 3 }}>
          *
        </span>
      )}
    </>
  )

  const caption = group ? (
    <span id={labelId} style={captionStyle}>
      {captionContent}
    </span>
  ) : (
    <label id={labelId} htmlFor={baseId} style={captionStyle}>
      {captionContent}
    </label>
  )

  const body = typeof children === 'function' ? children(control) : children

  return (
    <div
      className={['ui-field', className].filter(Boolean).join(' ')}
      data-invalid={error ? '' : undefined}
      {...(group
        ? { role: 'group', 'aria-labelledby': labelId, ...(describedBy ? { 'aria-describedby': describedBy } : {}) }
        : {})}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 5 : 'var(--field-gap, 6px)',
        minWidth: 0,
        ...style,
      }}
    >
      {inline ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {body}
          {caption}
        </div>
      ) : (
        <>
          {labelAside ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              {caption}
              <span style={{ fontSize: 'var(--t-th)', color: 'var(--muted)' }}>{labelAside}</span>
            </div>
          ) : (
            caption
          )}
          {body}
        </>
      )}

      {error ? (
        <div
          id={errorId}
          role="alert"
          style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 'var(--t-meta)', color: 'var(--danger-text)' }}
        >
          <Icon name="error" size={14} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      ) : null}
      {hint ? (
        <span id={hintId} style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
          {hint}
        </span>
      ) : null}
    </div>
  )
}

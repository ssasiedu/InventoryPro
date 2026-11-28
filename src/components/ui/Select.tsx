import { forwardRef, useId, type SelectHTMLAttributes } from 'react'
import { Field } from './Input'
import { cn } from './cn'

export interface Option {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
  hint?: string
  options: Option[]
  placeholder?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ label, error, hint, options, placeholder, className, id, required, ...rest }, ref) {
  const auto = useId()
  return (
    <Field label={label} error={error} hint={hint} htmlFor={id ?? auto} required={required} className={className}>
      <select ref={ref} id={id ?? auto} required={required} aria-invalid={!!error} className={cn('input', error && 'border-red-600')} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  )
})

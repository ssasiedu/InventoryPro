import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { cn } from './cn'

export function Field({ label, error, hint, children, htmlFor, required, className }: { label?: string; error?: string; hint?: string; children: ReactNode; htmlFor?: string; required?: boolean; className?: string }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="label">
          {label}
          {required && <span className="text-red-700"> *</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-fg-muted">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  )
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
  suffix?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, error, hint, suffix, className, id, required, ...rest }, ref) {
  const auto = useId()
  const inputId = id ?? auto
  return (
    <Field label={label} error={error} hint={hint} htmlFor={inputId} required={required} className={className}>
      <div className="relative">
        <input ref={ref} id={inputId} required={required} aria-invalid={!!error} className={cn('input', error && 'border-red-600', suffix ? 'pr-10' : '')} {...rest} />
        {suffix && <span className="absolute inset-y-0 right-3 flex items-center text-xs text-fg-muted">{suffix}</span>}
      </div>
    </Field>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }>(function Textarea(
  { label, error, className, id, ...rest },
  ref,
) {
  const auto = useId()
  return (
    <Field label={label} error={error} htmlFor={id ?? auto} className={className}>
      <textarea ref={ref} id={id ?? auto} className={cn('input min-h-[88px] py-2', error && 'border-red-600')} {...rest} />
    </Field>
  )
})

/** Money input: keeps the raw string (never a float) and shows GH₵. */
export const MoneyInput = forwardRef<HTMLInputElement, InputProps>(function MoneyInput(props, ref) {
  return <Input ref={ref} inputMode="decimal" pattern="^-?[0-9,]*(\.[0-9]{0,2})?$" suffix="GH₵" {...props} />
})

export function Checkbox({ label, checked, onChange, disabled, id }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; id?: string }) {
  const auto = useId()
  return (
    <label htmlFor={id ?? auto} className="inline-flex min-h-touch cursor-pointer items-center gap-2 text-sm">
      <input id={id ?? auto} type="checkbox" className="h-5 w-5 accent-[rgb(var(--primary))]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

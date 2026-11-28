import { useMemo } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z, type ZodTypeAny } from 'zod'
import { useSession } from '@/stores/session'
import { searchTable } from '@/lib/table'
import { normalizeGhPhone } from '@/lib/phone'
import { Checkbox, Combobox, Input, MoneyInput, Select, Textarea } from '@/components/ui'
import type { FieldSpec, Row } from './types'
import { useLookupLabel } from './lookup'

function schemaFor(f: FieldSpec): ZodTypeAny {
  const req = (s: z.ZodString) => (f.required ? s.min(1, `${f.label} is required`) : s)
  switch (f.type) {
    case 'checkbox':
      return z.boolean()
    case 'tags':
      return z.array(z.string())
    case 'money':
      return req(z.string()).refine((v) => v === '' || /^-?\d+(\.\d{1,2})?$/.test(v.replace(/,/g, '')), 'Enter an amount like 1200.50')
    case 'qty':
    case 'number':
    case 'percent':
    case 'rate':
      return req(z.string()).refine((v) => v === '' || /^-?\d+(\.\d+)?$/.test(v.replace(/,/g, '')), 'Enter a number')
    case 'email':
      return req(z.string()).refine((v) => v === '' || z.string().email().safeParse(v).success, 'Enter a valid email')
    case 'phone':
      return req(z.string()).refine((v) => v === '' || normalizeGhPhone(v) !== null, 'Enter a Ghana mobile number, e.g. 024 412 3456')
    default:
      return req(z.string())
  }
}

function toFormValue(f: FieldSpec, v: unknown): unknown {
  if (f.type === 'checkbox') return Boolean(v ?? f.defaultValue ?? false)
  if (f.type === 'tags') return Array.isArray(v) ? v : []
  if (v === null || v === undefined) return f.defaultValue === undefined ? '' : String(f.defaultValue)
  if (f.type === 'percent' && typeof v === 'number') return String(v)
  return String(v)
}

/** Converts form values to API values: empty strings → null, numbers stay strings (exact numeric in Postgres). */
export function toApiValues(fields: FieldSpec[], values: Row): Row {
  const out: Row = {}
  for (const f of fields) {
    if (!(f.name in values)) continue
    const v = values[f.name]
    if (f.type === 'checkbox' || f.type === 'tags') out[f.name] = v
    else if (v === '' || v === undefined) out[f.name] = null
    else if (['money', 'qty', 'number', 'percent', 'rate'].includes(f.type)) out[f.name] = String(v).replace(/,/g, '')
    else out[f.name] = v
  }
  return out
}

export function ResourceForm({ fields, initial, onSubmit, formId, disabled }: { fields: FieldSpec[]; initial: Row; onSubmit: (v: Row) => void | Promise<void>; formId: string; disabled?: boolean }) {
  const { can, branchId } = useSession()
  const visibleFields = fields.filter((f) => !f.perm || can(f.perm))
  const schema = useMemo(() => z.object(Object.fromEntries(visibleFields.map((f) => [f.name, schemaFor(f)]))).passthrough(), [visibleFields])
  const defaults = useMemo(() => Object.fromEntries(visibleFields.map((f) => [f.name, toFormValue(f, initial[f.name])])), [visibleFields, initial])
  const { control, register, handleSubmit, watch, formState: { errors } } = useForm<Row>({ resolver: zodResolver(schema), defaultValues: defaults })
  const values = watch()

  return (
    <form id={formId} onSubmit={handleSubmit((v) => onSubmit(toApiValues(visibleFields, v)))} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {visibleFields.map((f) => {
        if (f.showIf && !f.showIf(values)) return null
        const ro = disabled || (typeof f.readOnly === 'function' ? f.readOnly(values) : !!f.readOnly)
        const err = errors[f.name]?.message as string | undefined
        const span = f.span === 2 || f.type === 'textarea' ? 'sm:col-span-2' : ''
        const section = f.section ? <h3 key={`${f.name}-s`} className="text-sm font-semibold sm:col-span-2 pt-2">{f.section}</h3> : null
        let input
        if (f.type === 'checkbox') {
          input = <Controller control={control} name={f.name} render={({ field }) => <Checkbox label={f.label} checked={Boolean(field.value)} onChange={field.onChange} disabled={ro} />} />
        } else if (f.type === 'select') {
          input = <Select label={f.label} required={f.required} error={err} hint={f.hint} options={f.options ?? []} placeholder={f.required ? undefined : '—'} disabled={ro} {...register(f.name)} />
        } else if (f.type === 'lookup' && f.lookup) {
          const lk = f.lookup
          input = (
            <Controller control={control} name={f.name} render={({ field }) => (
              <LookupInput label={f.label} required={f.required} error={err} disabled={ro} value={(field.value as string) || null} onChange={field.onChange}
                spec={lk} branchId={branchId} initialLabel={(initial[`${f.name}__label`] as string) ?? undefined} />
            )} />
          )
        } else if (f.type === 'textarea') {
          input = <Textarea label={f.label} error={err} disabled={ro} {...register(f.name)} />
        } else if (f.type === 'tags') {
          input = (
            <Controller control={control} name={f.name} render={({ field }) => (
              <Input label={f.label} hint="Separate with commas" disabled={ro} value={((field.value as string[]) ?? []).join(', ')}
                onChange={(e) => field.onChange(e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
            )} />
          )
        } else if (f.type === 'money') {
          input = <MoneyInput label={f.label} required={f.required} error={err} hint={f.hint} disabled={ro} {...register(f.name)} />
        } else {
          const type = { date: 'date', time: 'time', email: 'email', phone: 'tel', color: 'color' }[f.type as string] ?? 'text'
          const mode = ['number', 'qty', 'percent', 'rate'].includes(f.type) ? 'decimal' : undefined
          input = <Input label={f.label} required={f.required} error={err} hint={f.hint} type={type} inputMode={mode} placeholder={f.placeholder} disabled={ro}
            suffix={f.type === 'percent' ? '%' : undefined} {...register(f.name)} />
        }
        return (
          <div key={f.name} className={span} style={{ display: 'contents' }}>
            {section}
            <div className={span}>{input}</div>
          </div>
        )
      })}
    </form>
  )
}

function LookupInput({ label, required, error, disabled, value, onChange, spec, branchId, initialLabel }: {
  label: string; required?: boolean; error?: string; disabled?: boolean; value: string | null; onChange: (v: string | null) => void
  spec: NonNullable<FieldSpec['lookup']>; branchId: string | null; initialLabel?: string
}) {
  const labelQuery = useLookupLabel(spec, value, initialLabel)
  return (
    <Combobox label={label} required={required} error={error} disabled={disabled} value={value} valueLabel={labelQuery}
      queryKey={`lk:${spec.table}:${branchId}`}
      onChange={(v) => onChange(v)}
      search={async (q) => {
        const rows = await searchTable(spec.table, spec.search, q, spec.select ?? '*', 25, (qq) => {
          let x = spec.base ? spec.base(qq) : qq
          if (spec.branchCol && branchId) x = x.or(`${spec.branchCol}.eq.${branchId},${spec.branchCol}.is.null`)
          return x
        })
        return rows.map((r) => ({
          value: String(r[spec.value ?? 'id']),
          label: typeof spec.label === 'function' ? spec.label(r) : String(r[spec.label] ?? ''),
          sublabel: spec.sublabel?.(r),
        }))
      }} />
  )
}

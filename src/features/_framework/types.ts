import type { ReactNode } from 'react'
import type { Column, FilterDef, Option } from '@/components/ui'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Q = any
export type Row = Record<string, unknown>

export interface LookupSpec {
  table: string
  value?: string
  label: string | ((r: Row) => string)
  sublabel?: (r: Row) => string
  search: string[]
  select?: string
  base?: (q: Q) => Q
  /** limit choices to the selected branch (bins, bank accounts, employees …) */
  branchCol?: string
}

export type FieldType = 'text' | 'number' | 'money' | 'qty' | 'percent' | 'rate' | 'date' | 'time' | 'select' | 'lookup' | 'checkbox' | 'textarea' | 'tags' | 'phone' | 'email' | 'color'

export interface FieldSpec {
  name: string
  label: string
  type: FieldType
  required?: boolean
  options?: Option[]
  lookup?: LookupSpec
  placeholder?: string
  hint?: string
  defaultValue?: unknown
  span?: 1 | 2 | 3
  readOnly?: boolean | ((v: Row) => boolean)
  perm?: string
  showIf?: (v: Row) => boolean
  /** section heading shown before this field */
  section?: string
}

export interface ResourceConfig {
  key: string
  title: string
  singular: string
  description?: string
  from: string
  select?: string
  writeTable?: string
  search?: string[]
  branchCol?: string | null
  /** new records get the working branch in this column */
  branchField?: string | null
  base?: (q: Q) => Q
  columns: Column<Row>[]
  filters?: FilterDef[]
  filterMap?: Record<string, (q: Q, v: string) => Q>
  fields?: FieldSpec[]
  defaultSort?: { key: string; dir: 'asc' | 'desc' }
  viewPerm?: string
  editPerm?: string
  rowLink?: (r: Row) => string | null
  newLink?: string
  defaults?: () => Row
  transform?: (v: Row) => Row
  deletable?: boolean
  noOrg?: boolean
  importEntity?: string
  toolbar?: ReactNode
  emptyTitle?: string
}

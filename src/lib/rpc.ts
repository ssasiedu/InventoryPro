import { db, supabase, SUPABASE_URL } from './supabase'
import type { Database } from '@/types/database'

type Fns = Database['public']['Functions']
export type RpcName = keyof Fns
export type RpcArgs<N extends RpcName> = Fns[N]['Args']
export type RpcReturn<N extends RpcName> = Fns[N]['Returns']

export class ApiError extends Error {
  code?: string
  details?: string
  constructor(message: string, code?: string, details?: string) {
    super(message)
    this.code = code
    this.details = details
  }
}

/** Turns Postgres/PostgREST errors into a sentence a cashier can act on. */
export function friendlyError(e: { message?: string; code?: string; details?: string; hint?: string } | null | undefined): string {
  const m = e?.message ?? 'Something went wrong'
  if (e?.code === '42501' && /permission denied for (table|function)/.test(m)) return 'You do not have permission for this action.'
  if (e?.code === '23505') return 'This record already exists (duplicate code or number).'
  if (e?.code === '23503') return 'This record is linked to other records and cannot be removed.'
  if (e?.code === 'PGRST301' || /JWT expired/i.test(m)) return 'Your session has expired. Please sign in again.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'No connection to the server. Check your internet and try again.'
  return m.replace(/^FAIL: /, '')
}

/** Typed RPC call that throws an ApiError with a friendly message. */
export async function rpc<N extends RpcName>(fn: N, args?: RpcArgs<N>): Promise<RpcReturn<N>> {
  const { data, error } = await db.rpc(fn as string, (args ?? {}) as Record<string, unknown>)
  if (error) throw new ApiError(friendlyError(error), error.code, error.details)
  return data as RpcReturn<N>
}

/** Posting functions return {status: 'posted' | 'approval_required' | ...}. */
export interface PostingResult {
  status: string
  id?: string
  doc_no?: string
  approval_id?: string
  message?: string
  reason?: string
  [k: string]: unknown
}

export function asPosting(v: unknown): PostingResult {
  return (v ?? { status: 'unknown' }) as PostingResult
}

/** Calls an Edge Function with the user's session. */
export async function callEdge<T = unknown>(name: string, body: Record<string, unknown> = {}, opts: { anonymous?: boolean } = {}): Promise<T> {
  const { data: session } = await supabase.auth.getSession()
  const token = opts.anonymous ? (import.meta.env.VITE_SUPABASE_ANON_KEY as string) : session.session?.access_token
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as { error?: string } & T
  if (!res.ok) throw new ApiError(json.error ?? `Request failed (${res.status})`)
  return json
}

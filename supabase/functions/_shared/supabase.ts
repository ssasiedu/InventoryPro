// Supabase clients. The service-role key only ever exists here, inside Edge Functions.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4'
import { HttpError } from './http.ts'

const URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

export function adminClient(): SupabaseClient {
  return createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } })
}

/** Client acting as the caller (their JWT), so RLS and permission checks in SQL apply. */
export function userClient(req: Request): SupabaseClient {
  const auth = req.headers.get('Authorization') ?? ''
  return createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: auth } } })
}

export function anonClient(): SupabaseClient {
  return createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function bearer(req: Request): string {
  return (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
}

/** True when the call comes from pg_cron / another function using the service-role key. */
export function isServiceCall(req: Request): boolean {
  return !!SERVICE && bearer(req) === SERVICE
}

export interface Caller { userId: string; kind: string; orgId: string | null; permissions: string[]; client: SupabaseClient }

/** Resolves the signed-in caller through my_session(); throws 401 when not signed in. */
export async function requireCaller(req: Request): Promise<Caller> {
  const token = bearer(req)
  if (!token || token === ANON) throw new HttpError(401, 'Please sign in')
  const client = userClient(req)
  const { data: user, error } = await client.auth.getUser(token)
  if (error || !user?.user) throw new HttpError(401, 'Your session has expired. Please sign in again.')
  const { data: s, error: e2 } = await client.rpc('my_session')
  if (e2) throw new HttpError(403, e2.message)
  const sess = (s ?? {}) as { kind?: string; org?: { id: string } | null; permissions?: string[] }
  return { userId: user.user.id, kind: sess.kind ?? 'none', orgId: sess.org?.id ?? null, permissions: sess.permissions ?? [], client }
}

export function hasPerm(c: Caller, perm: string): boolean {
  return c.permissions.includes('admin.all') || c.permissions.includes(perm)
}

export async function getSetting<T>(admin: SupabaseClient, orgId: string, key: string, fallback: T): Promise<T> {
  const { data } = await admin.from('settings').select('value').eq('org_id', orgId).is('branch_id', null).eq('key', key).maybeSingle()
  return (data?.value as T) ?? fallback
}

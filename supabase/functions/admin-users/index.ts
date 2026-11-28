// Staff user administration that needs the Auth admin API (service role): create a sign-in, reset a password.
// Profile, roles and branches are then saved through upsert_staff_user() as the calling admin (users.manage).
import { serve, json, HttpError, requireString } from '../_shared/http.ts'
import { adminClient, hasPerm, requireCaller } from '../_shared/supabase.ts'

const tempPassword = () => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => a[b % a.length]).join('') + '!7'
}

serve(async (req, body) => {
  const c = await requireCaller(req)
  if (c.kind !== 'staff' || !hasPerm(c, 'users.manage')) throw new HttpError(403, 'You do not have permission to manage users')
  const admin = adminClient()
  const action = String(body.action ?? '')

  if (action === 'create') {
    const email = requireString(body.email, 'email').toLowerCase()
    const password = body.password ? String(body.password) : tempPassword()
    if (password.length < 10) throw new HttpError(400, 'The temporary password must be at least 10 characters')
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: body.full_name ?? '' } })
    if (error || !data.user) throw new HttpError(400, error?.message ?? 'Could not create the user')
    const p = { ...body, user_id: data.user.id, email }
    delete (p as Record<string, unknown>).password
    delete (p as Record<string, unknown>).action
    const { data: prof, error: e2 } = await c.client.rpc('upsert_staff_user', { p })
    if (e2) { await admin.auth.admin.deleteUser(data.user.id); throw new HttpError(400, e2.message) }
    await admin.from('profiles').update({ must_change_password: true }).eq('id', data.user.id)
    return json({ profile: prof, temp_password: body.password ? undefined : password })
  }

  if (action === 'reset_password') {
    const userId = requireString(body.user_id, 'user_id')
    const { data: prof } = await admin.from('profiles').select('org_id').eq('id', userId).maybeSingle()
    if (!prof || prof.org_id !== c.orgId) throw new HttpError(404, 'User not found')
    const password = tempPassword()
    const { error } = await admin.auth.admin.updateUserById(userId, { password })
    if (error) throw new HttpError(400, error.message)
    await admin.from('profiles').update({ must_change_password: true }).eq('id', userId)
    await admin.from('audit_log').insert({ org_id: c.orgId, table_name: 'profiles', record_id: userId, action: 'RESET_PASSWORD', actor: c.userId })
    return json({ temp_password: password })
  }

  if (action === 'set_active') {
    const userId = requireString(body.user_id, 'user_id')
    const { data: prof } = await admin.from('profiles').select('org_id').eq('id', userId).maybeSingle()
    if (!prof || prof.org_id !== c.orgId) throw new HttpError(404, 'User not found')
    if (userId === c.userId) throw new HttpError(400, 'You cannot disable your own account')
    const active = Boolean(body.active)
    const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
    if (error) throw new HttpError(400, error.message)
    await admin.from('profiles').update({ is_active: active }).eq('id', userId)
    return json({ ok: true })
  }
  throw new HttpError(400, 'Unknown action')
})

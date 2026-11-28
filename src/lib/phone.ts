/** Ghana phone helpers: normalise to 233XXXXXXXXX (same rules as normalize_gh_phone in Postgres). */
export function normalizeGhPhone(input: string | null | undefined): string | null {
  let d = (input ?? '').replace(/\D/g, '')
  if (d.startsWith('00233')) d = d.slice(2)
  if (d.length === 10 && d.startsWith('0')) d = `233${d.slice(1)}`
  if (d.length === 9) d = `233${d}`
  return /^233\d{9}$/.test(d) ? d : null
}

/** "0244 123 456" for display. */
export function displayGhPhone(input: string | null | undefined): string {
  const n = normalizeGhPhone(input)
  if (!n) return input ?? ''
  const local = `0${n.slice(3)}`
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
}

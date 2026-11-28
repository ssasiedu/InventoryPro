/** SMS segment counter (GSM-7 vs UCS-2), matching sms_segments() in Postgres. */
const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
const GSM_EXT = '^{}\\[~]|€'

export interface SegmentInfo {
  encoding: 'GSM-7' | 'UCS-2'
  length: number
  segments: number
  perSegment: number
  remaining: number
}

export function smsSegments(text: string): SegmentInfo {
  const chars = [...text]
  const gsm = chars.every((c) => GSM_BASIC.includes(c) || GSM_EXT.includes(c))
  if (gsm) {
    const length = chars.reduce((n, c) => n + (GSM_EXT.includes(c) ? 2 : 1), 0)
    const single = length <= 160
    const per = single ? 160 : 153
    const segments = length === 0 ? 0 : single ? 1 : Math.ceil(length / 153)
    return { encoding: 'GSM-7', length, segments, perSegment: per, remaining: segments === 0 ? 160 : segments * per - length }
  }
  const length = chars.length
  const single = length <= 70
  const per = single ? 70 : 67
  const segments = single ? 1 : Math.ceil(length / 67)
  return { encoding: 'UCS-2', length, segments, perSegment: per, remaining: segments * per - length }
}

/** Renders {{placeholders}} like render_template() in Postgres; unknown placeholders become empty. */
export function renderTemplate(body: string, vars: Record<string, string | number | null | undefined>): string {
  return body.replace(/\{\{([a-z_]+)\}\}/g, (_, k: string) => (vars[k] ?? '').toString())
}

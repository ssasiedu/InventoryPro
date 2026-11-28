// Small HTTP helpers shared by every Edge Function.
export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

/** Wraps a handler with CORS, JSON parsing and uniform error responses (no stack traces leak to clients). */
export function serve(handler: (req: Request, body: Record<string, unknown>) => Promise<Response>): void {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    let body: Record<string, unknown> = {}
    if (req.method === 'POST') {
      const text = await req.text()
      if (text) {
        try { body = JSON.parse(text) } catch {
          // Hubtel and SMS gateways sometimes post form-encoded bodies
          body = Object.fromEntries(new URLSearchParams(text))
        }
      }
    }
    try {
      return await handler(req, body)
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 400
      const message = e instanceof Error ? e.message : String(e)
      if (status >= 500) console.error(message)
      return json({ error: message }, status)
    }
  })
}

export function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown'
}

export function requireString(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `${name} is required`)
  return v.trim()
}

import { useEffect, useRef } from 'react'
import SignaturePad from 'signature_pad'
import { Button } from './Button'

/** On-screen signature (proof of delivery). Calls onChange with a PNG blob, or null when cleared. */
export function SignatureField({ onChange, label = 'Signature' }: { onChange: (png: Blob | null) => void; label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pad = useRef<SignaturePad | null>(null)
  useEffect(() => {
    if (!canvas.current) return
    const c = canvas.current
    const ratio = Math.max(window.devicePixelRatio || 1, 1)
    c.width = c.offsetWidth * ratio
    c.height = c.offsetHeight * ratio
    c.getContext('2d')?.scale(ratio, ratio)
    const p = new SignaturePad(c, { penColor: '#0f172a', backgroundColor: 'rgb(255,255,255)' })
    p.addEventListener('endStroke', () => c.toBlob((b) => onChange(b)))
    pad.current = p
    return () => p.off()
  }, [onChange])
  return (
    <div>
      <div className="label">{label}</div>
      <canvas ref={canvas} className="h-40 w-full touch-none rounded-brand border border-border bg-white" aria-label="Signature pad" />
      <Button variant="ghost" size="sm" className="mt-1" onClick={() => { pad.current?.clear(); onChange(null) }}>Clear signature</Button>
    </div>
  )
}

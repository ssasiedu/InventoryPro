import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export function QrCode({ value, size = 96, className }: { value: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string>('')
  useEffect(() => {
    QRCode.toDataURL(value, { width: size * 2, margin: 0, errorCorrectionLevel: 'M' }).then(setSrc).catch(() => setSrc(''))
  }, [value, size])
  return src ? <img src={src} width={size} height={size} alt="QR code" className={className} /> : null
}

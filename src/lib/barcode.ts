/** Barcode input: USB/Bluetooth scanners type fast and end with Enter; phone cameras use the BarcodeDetector API. */
export function isFastTyping(timestamps: number[]): boolean {
  if (timestamps.length < 4) return false
  const gaps = timestamps.slice(1).map((t, i) => t - timestamps[i])
  return gaps.every((g) => g < 35)
}

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> }
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike

export function cameraScanSupported(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia
}

/** Opens the rear camera and resolves with the first barcode read. */
export async function scanWithCamera(video: HTMLVideoElement, signal: AbortSignal): Promise<string> {
  const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector
  const detector = new Ctor({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'] })
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
  video.srcObject = stream
  await video.play()
  try {
    while (!signal.aborted) {
      const codes = await detector.detect(video)
      if (codes.length > 0) return codes[0].rawValue
      await new Promise((r) => setTimeout(r, 150))
    }
    throw new Error('Scan cancelled')
  } finally {
    stream.getTracks().forEach((t) => t.stop())
  }
}

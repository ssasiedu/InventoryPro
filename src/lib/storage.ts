import { supabase, SUPABASE_URL } from './supabase'

export type PrivateBucket = 'attachments' | 'signatures' | 'employee-docs' | 'cheque-scans'
export type PublicBucket = 'product-images' | 'branding'

/** Product images and logos: seeded placeholders live in /public/placeholders, everything else in Storage. */
export function publicImageUrl(path: string | null | undefined, bucket: PublicBucket = 'product-images'): string {
  if (!path) return '/placeholders/product.svg'
  if (path.startsWith('placeholders/') || path.startsWith('/')) return path.startsWith('/') ? path : `/${path}`
  if (/^https?:\/\//.test(path)) return path
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`
}

/** Private files are only served through short-lived signed URLs. */
export async function signedUrl(bucket: PrivateBucket, path: string, seconds = 300): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds)
  if (error) throw error
  return data.signedUrl
}

/** Path convention used by the storage policies: <org>/<branch|org>/<entity>/<file>. */
export function storagePath(orgId: string, branchId: string | null, entity: string, fileName: string): string {
  const safe = fileName.replace(/[^\w.-]+/g, '_').slice(-80)
  return `${orgId}/${branchId ?? 'org'}/${entity}/${Date.now()}_${safe}`
}

export async function uploadFile(bucket: PrivateBucket | PublicBucket, path: string, file: Blob, contentType?: string): Promise<string> {
  const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, contentType: contentType ?? (file as File).type })
  if (error) throw error
  return path
}

/** Downscales an image in the browser (used for product thumbnails and photos taken on phones). */
export async function resizeImage(file: File, maxSize: number, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/webp', quality))
}

/** Uploads a product image plus a 320 px thumbnail; returns both paths. */
export async function uploadProductImage(orgId: string, productId: string, file: File): Promise<{ path: string; thumb: string }> {
  const base = `${orgId}/${productId}/${Date.now()}`
  const full = await resizeImage(file, 1400)
  const thumb = await resizeImage(file, 320, 0.75)
  await uploadFile('product-images', `${base}.webp`, full, 'image/webp')
  await uploadFile('product-images', `${base}_thumb.webp`, thumb, 'image/webp')
  return { path: `${base}.webp`, thumb: `${base}_thumb.webp` }
}

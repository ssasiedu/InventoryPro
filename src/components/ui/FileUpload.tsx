import { useRef, useState } from 'react'
import { Paperclip } from 'lucide-react'
import { Button } from './Button'

export function FileUpload({ onFiles, accept, multiple, label = 'Attach files', capture, disabled }: { onFiles: (files: File[]) => Promise<void> | void; accept?: string; multiple?: boolean; label?: string; capture?: 'environment' | 'user'; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <input ref={ref} type="file" className="hidden" accept={accept} multiple={multiple} capture={capture}
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])]
          if (files.length === 0) return
          setBusy(true)
          try { await onFiles(files) } finally { setBusy(false); if (ref.current) ref.current.value = '' }
        }} />
      <Button variant="outline" icon={<Paperclip className="h-4 w-4" />} loading={busy} disabled={disabled} onClick={() => ref.current?.click()}>{label}</Button>
    </>
  )
}

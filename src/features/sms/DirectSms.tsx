import { useState, type ReactNode } from 'react'
import { MessageSquare } from 'lucide-react'
import { toast } from 'sonner'
import { rpc } from '@/lib/rpc'
import { smsSegments } from '@/lib/sms'
import { useSession } from '@/stores/session'
import { Button, Modal, Textarea } from '@/components/ui'

/** Direct SMS from a customer, employee, driver or document card, with a character and segment counter; logged on the record. */
export function DirectSmsButton({ phone, relatedType, relatedId, branchId, defaultMessage = '', icon, label = 'Send SMS' }: { phone: string; relatedType: string; relatedId: string; branchId?: string | null; defaultMessage?: string; icon?: ReactNode; label?: string }) {
  const { can } = useSession()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(defaultMessage)
  const [busy, setBusy] = useState(false)
  if (!can('sms.send')) return null
  const seg = smsSegments(text)
  return (
    <>
      <Button variant="outline" icon={icon ?? <MessageSquare className="h-4 w-4" />} onClick={() => { setText(defaultMessage); setOpen(true) }}>{label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`SMS to ${phone}`} size="sm"
        footer={<Button loading={busy} disabled={!text.trim()} onClick={async () => {
          setBusy(true)
          try {
            await rpc('send_direct_sms', { p_phone: phone, p_message: text, p_related_type: relatedType, p_related_id: relatedId, p_branch: (branchId ?? null) as string })
            toast.success('SMS queued')
            setOpen(false)
          } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
        }}>Send</Button>}>
        <Textarea label="Message" value={text} onChange={(e) => setText(e.target.value)} rows={5} />
        <p className="mt-1 text-xs text-fg-muted">{seg.length} characters · {seg.segments} SMS segment{seg.segments === 1 ? '' : 's'} ({seg.encoding}) · {seg.remaining} left in this segment</p>
      </Modal>
    </>
  )
}

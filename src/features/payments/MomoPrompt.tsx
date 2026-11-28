import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Loader2, Smartphone, XCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { callEdge } from '@/lib/rpc'
import { useRealtime } from '@/hooks/useRealtime'
import { normalizeGhPhone } from '@/lib/phone'
import { formatMoney } from '@/lib/money'
import { Button, Input, Modal, Select } from '@/components/ui'

/**
 * Hubtel Receive Money: sends a payment prompt to the customer's phone. The customer approves on the phone; the
 * screen follows the transaction live (Pending → Success/Failed). On success the callback posts the receipt
 * (and the invoice, if it was still a draft) on the server – the browser never posts money.
 */
export function MomoPrompt({ open, onClose, invoiceId, amount, defaultPhone, onSuccess }: { open: boolean; onClose: () => void; invoiceId: string; amount: string; defaultPhone?: string | null; onSuccess: () => void }) {
  const [phone, setPhone] = useState(defaultPhone ?? '')
  const [network, setNetwork] = useState('mtn-gh')
  const [value, setValue] = useState(amount)
  const [txId, setTxId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) { setValue(amount); setTxId(null); setError(null); setPhone(defaultPhone ?? '') }
  }, [open, amount, defaultPhone])
  const { data: tx, refetch } = useQuery({
    queryKey: ['hubtel-tx', txId],
    enabled: !!txId,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 4000 : false),
    queryFn: async () => (await supabase.from('hubtel_transactions').select('*').eq('id', txId!).single()).data,
  })
  useRealtime('hubtel_transactions', txId ? `id=eq.${txId}` : undefined, () => void refetch(), !!txId)
  useEffect(() => {
    if (tx?.status === 'success') onSuccess()
  }, [tx?.status]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!normalizeGhPhone(phone)) return setError('Enter the customer’s MoMo number')
    setBusy(true)
    setError(null)
    try {
      const res = await callEdge<{ transaction_id: string }>('hubtel-receive-money', { invoice_id: invoiceId, amount: value, phone, network })
      setTxId(res.transaction_id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="MoMo payment (Hubtel)" size="sm"
      footer={!txId ? <Button icon={<Smartphone className="h-4 w-4" />} loading={busy} onClick={send}>Send prompt</Button> : <Button variant="outline" onClick={onClose}>Close</Button>}>
      {!txId ? (
        <div className="space-y-3">
          <Input label="Customer MoMo number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Select label="Network" value={network} onChange={(e) => setNetwork(e.target.value)} options={[{ value: 'mtn-gh', label: 'MTN MoMo' }, { value: 'vodafone-gh', label: 'Telecel Cash' }, { value: 'tigo-gh', label: 'AirtelTigo Money' }]} />
          <Input label="Amount (GH₵)" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-6 text-center" aria-live="polite">
          {(!tx || tx.status === 'pending') && <><Loader2 className="h-12 w-12 animate-spin text-primary" /><div className="font-semibold">Waiting for the customer to approve on their phone…</div><div className="text-sm text-fg-muted">{formatMoney(value)} to {phone}</div></>}
          {tx?.status === 'success' && <><CheckCircle2 className="h-12 w-12 text-green-700" /><div className="font-semibold">Payment received – receipt posted</div></>}
          {(tx?.status === 'failed' || tx?.status === 'expired') && <><XCircle className="h-12 w-12 text-red-700" /><div className="font-semibold">Payment {tx.status}</div><div className="text-sm">{tx.error}</div><Button variant="outline" onClick={() => setTxId(null)}>Try again</Button></>}
        </div>
      )}
    </Modal>
  )
}

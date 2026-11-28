/**
 * Offline-tolerant POS: sales made during an outage are kept in IndexedDB with a temporary number
 * (OFF-<device>-<n>) and synced through pos_pay_and_post when the connection returns. The server is idempotent on
 * offline_ref, so a sale is never posted twice. Hubtel payments need a connection and are never queued.
 */
export interface QueuedSale {
  ref: string
  createdAt: string
  invoice: Record<string, unknown>
  payments: Record<string, unknown>[]
  total: string
  status: 'queued' | 'syncing' | 'synced' | 'conflict'
  error?: string
  docNo?: string
}

const DB = 'inventorypro-pos'
const STORE = 'sales'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'ref' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const r = fn(t.objectStore(STORE))
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export function deviceId(): string {
  let id = localStorage.getItem('pos:device')
  if (!id) {
    id = Math.random().toString(36).slice(2, 6).toUpperCase()
    localStorage.setItem('pos:device', id)
  }
  return id
}

export function nextOfflineRef(): string {
  const n = Number(localStorage.getItem('pos:offline-seq') ?? '0') + 1
  localStorage.setItem('pos:offline-seq', String(n))
  return `OFF-${deviceId()}-${String(n).padStart(5, '0')}`
}

export const offlineQueue = {
  add: (s: QueuedSale) => tx('readwrite', (st) => st.put(s)),
  update: (s: QueuedSale) => tx('readwrite', (st) => st.put(s)),
  remove: (ref: string) => tx('readwrite', (st) => st.delete(ref)),
  all: () => tx<QueuedSale[]>('readonly', (st) => st.getAll() as IDBRequest<QueuedSale[]>),
}

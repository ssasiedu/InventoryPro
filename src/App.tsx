import { RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { queryClient } from '@/lib/query'
import { SessionProvider } from '@/stores/session'
import { configMissing } from '@/lib/supabase'
import { router } from './routes'

export function App() {
  if (configMissing) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <h1 className="text-xl font-semibold">InventoryPro is not configured</h1>
        <p className="mt-2 text-sm">Copy <code>.env.example</code> to <code>.env</code> and set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart <code>npm run dev</code>. See README → “Supabase setup”.</p>
      </div>
    )
  }
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <RouterProvider router={router} />
        <Toaster richColors position="top-right" closeButton />
      </SessionProvider>
    </QueryClientProvider>
  )
}

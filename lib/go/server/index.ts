import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { GO_EVENT, TEST_HEADER, TOKEN_HEADER, goTopic, type GoSignal, type ServerError } from '../api'
import { GO_LIVE_ENABLED } from '../config'
import { cryptoRandomInt } from '../random'
import { memoryStore } from './memory-store'
import { createService, type GoService } from './service'
import type { GoStore } from './store'
import { supabaseStore } from './supabase-store'

const shared = globalThis as { goMemoryStore?: GoStore }

function store(): GoStore | null {
  // `npm run dev:go`: plays without the go_ tables, everything is gone after a restart.
  if (process.env.NODE_ENV === 'development' && process.env.GO_STORE === 'memory') {
    return (shared.goMemoryStore ??= memoryStore({
      profiles: async () => {
        const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
        const { data } = await db.from('players').select('id').eq('is_active', true)
        return (data ?? []).map(p => p.id as string)
      },
    }))
  }
  const db = createAdminClient()
  return db && supabaseStore(db)
}

let sender: SupabaseClient | null = null
/** Tells all devices at the table to look again. If it gets lost, they notice with their next regular look. */
async function announce(isTest: boolean, signal: GoSignal) {
  try {
    sender ??= createAdminClient() ?? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    await sender.channel(goTopic(isTest)).httpSend(GO_EVENT, signal, { timeout: 3000 })
  } catch (e) {
    console.error('Schnauz Go: Signal nicht gesendet', e instanceof Error ? e.message : e)
  }
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** Error answer without a table; `now` keeps the client's clock going. */
export const refuse = (error: ServerError, status: number) => json({ ok: false, error, now: Date.now(), me: null, table: null }, status)

/** Common frame of all routes: who is asking, is the server set up, and no database errors to the outside. */
export async function handle(req: Request, run: (go: GoService, who: { token: string | null; isTest: boolean }, body: Record<string, unknown>) => Promise<unknown>) {
  const s = store()
  if (!s) return refuse('notConfigured', 503)
  let body: Record<string, unknown> = {}
  if (req.method !== 'GET') {
    const raw = await req.json().catch(() => null)
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return refuse('badRequest', 400)
    body = raw as Record<string, unknown>
  }
  const isTest = req.headers.get(TEST_HEADER) === '1'
  let signal: GoSignal | null = null
  try {
    const go = createService({
      store: s, random: cryptoRandomInt, live: GO_LIVE_ENABLED, adminCode: process.env.GO_ADMIN_CODE,
      notify: n => { signal = signal?.table === n.table ? { ...signal, ...n } : n },
    })
    const answer = await run(go, { token: req.headers.get(TOKEN_HEADER), isTest }, body)
    return answer instanceof Response ? answer : json(answer)
  } catch (e) {
    console.error('Schnauz Go:', e instanceof Error ? e.message : e)
    // PGRST202/205: function or table unknown, i.e. the migration hasn't been run yet.
    const missing = e instanceof Error && /^(PGRST20[25]|42P01)/.test(e.message)
    return refuse(missing ? 'notConfigured' : 'failed', missing ? 503 : 500)
  } finally {
    // One signal per request, sent after the answer so nobody has to wait for it.
    const last = signal
    if (last) after(() => announce(isTest, last))
  }
}

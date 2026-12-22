import { handle, refuse } from '@/lib/go/server'
import { parseMessage } from '@/lib/go/server/commands'

/** { kind: 'text' | 'emoji', body }: says something at the table. */
export function POST(req: Request) {
  return handle(req, async (go, { token, isTest }, body) => {
    const message = parseMessage(body)
    if (!message) return refuse('badMessage', 400)
    const error = await go.chat(token, isTest, message)
    return error ? { ok: false, error } : { ok: true }
  })
}

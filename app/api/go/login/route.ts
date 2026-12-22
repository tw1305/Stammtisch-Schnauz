import { handle, refuse } from '@/lib/go/server'
import { isUuid } from '@/lib/go/server/commands'

/** { playerId, pin?, create? }: logs this device in with a profile, or asks whether it has a PIN. */
export function POST(req: Request) {
  return handle(req, async (go, { isTest }, { playerId, pin, create }) =>
    isUuid(playerId) ? go.login(playerId, pin, create === true, isTest) : refuse('badRequest', 400))
}

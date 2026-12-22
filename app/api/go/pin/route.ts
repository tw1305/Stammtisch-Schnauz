import { handle, refuse } from '@/lib/go/server'
import { isUuid } from '@/lib/go/server/commands'

/** { playerId, code }: deletes a forgotten PIN. Needs the admin code (GO_ADMIN_CODE). */
export function DELETE(req: Request) {
  return handle(req, async (go, { isTest }, { playerId, code }) => {
    if (!isUuid(playerId)) return refuse('badRequest', 400)
    const error = await go.resetPin(playerId, code, isTest)
    return error ? refuse(error, 403) : { ok: true }
  })
}

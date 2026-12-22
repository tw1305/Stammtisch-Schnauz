import { handle, refuse } from '@/lib/go/server'
import { parseCommand } from '@/lib/go/server/commands'

/** The open table as the caller may see it. Also carries out whatever is due by the server's clock. */
export function GET(req: Request) {
  const after = Number(new URL(req.url).searchParams.get('after'))
  return handle(req, (go, { token, isTest }) => go.view(token, isTest, Number.isSafeInteger(after) && after > 0 ? after : 0))
}

/** One command (sit down, start, play a card ...), see GoCommand. */
export function POST(req: Request) {
  return handle(req, async (go, { token, isTest }, body) => {
    const command = parseCommand(body)
    return command ? go.command(token, isTest, command) : refuse('badRequest', 400)
  })
}

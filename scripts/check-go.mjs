/**
 * npm run check:go: checks the Schnauz Go setup. Only reads, and never prints a key.
 * 1. With the public key every go_ table and function must be locked.
 * 2. With the server key the tables must be there.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
const TABLES = ['go_tables', 'go_seats', 'go_player_pins', 'go_messages']
let bad = 0
const say = (ok, text) => {
  if (!ok) bad++
  console.log(`${ok ? '✓' : '✗'} ${text}`)
}
// New keys (sb_...) go into the apikey header only; the old ones are JWTs and belong in both.
const headers = key => ({ apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }) })
async function read(path, key) {
  const r = await fetch(`${url}/rest/v1/${path}`, { headers: headers(key) })
  const body = await r.json().catch(() => null)
  return { status: r.status, code: body?.code, rows: Array.isArray(body) ? body.length : null }
}

if (!url || !anon) {
  console.log('✗ .env.local fehlt oder ist unvollständig')
  process.exit(1)
}
for (const t of TABLES) {
  const r = await read(`${t}?select=*&limit=1`, anon)
  if (r.code === 'PGRST205') say(false, `${t}: gibt es noch nicht. Zuerst das SQL ausführen`)
  else say(r.code === '42501', `${t}: ${r.code === '42501' ? 'für den Browser gesperrt' : `NICHT gesperrt (Status ${r.status})`}`)
}
for (const [name, path] of [['sessions.mode', 'sessions?select=mode&limit=1'], ['rounds.go_round_id', 'rounds?select=go_round_id&limit=1']]) {
  say((await read(path, anon)).status === 200, `Spalte ${name}`)
}
if (!secret) say(false, 'SUPABASE_SERVICE_ROLE_KEY fehlt in .env.local')
else {
  for (const t of TABLES) {
    const r = await read(`${t}?select=*&limit=1`, secret)
    say(r.status === 200, `${t}: Server hat Zugriff${r.status === 200 ? '' : ` NICHT (Status ${r.status})`}`)
  }
}
const code = process.env.GO_ADMIN_CODE ?? ''
say(code.length >= 12, code.length >= 12 ? 'GO_ADMIN_CODE ist gesetzt' : 'GO_ADMIN_CODE fehlt oder hat weniger als 12 Zeichen')
console.log(bad ? `\n${bad} Punkt(e) offen.` : '\nAlles bereit für Schnauz Go online.')
process.exitCode = bad ? 1 : 0

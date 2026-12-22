/**
 * npm run dev:go: development server whose online tables live only in memory, so Schnauz Go
 * can be tried with several tabs without the go_ tables and without any key.
 */
import { spawn } from 'node:child_process'

const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, GO_STORE: 'memory' },
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', code => process.exit(code ?? 0))

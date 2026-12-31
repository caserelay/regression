import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export const runnerRoot = fileURLToPath(new URL('../', import.meta.url))
export const projectRoot = resolve(
  runnerRoot,
  process.env.CASERELAY_PROJECT?.trim() || '../data',
)

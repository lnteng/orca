import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { buildSync } from 'esbuild'
import SyncDatabase from '../sqlite/sync-database'
import { ForeignSqliteReaderClient } from './foreign-sqlite-reader-client'
import { prepareCodexGoalHookBody } from '../../shared/agent-hook-listener/providers/codex/codex-goal-hook-body'

let workerPath: string
let directory: string
let dbPath: string
let database: SyncDatabase
let client: ForeignSqliteReaderClient

beforeAll(() => {
  const cache = join(process.cwd(), 'node_modules', '.cache', 'goal-worker-test')
  mkdirSync(cache, { recursive: true })
  workerPath = join(cache, 'reader.cjs')
  buildSync({
    entryPoints: ['src/main/foreign-sqlite-readers/foreign-sqlite-reader-entry.ts'],
    outfile: workerPath,
    platform: 'node',
    format: 'cjs',
    bundle: true,
    packages: 'external',
    logLevel: 'silent'
  })
})
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'orca-codex-goal-reader-'))
  dbPath = join(directory, 'goals_1.sqlite')
  database = new SyncDatabase(dbPath)
  database.exec('CREATE TABLE thread_goals (thread_id TEXT PRIMARY KEY, status TEXT NOT NULL)')
  database.prepare('INSERT INTO thread_goals VALUES (?, ?)').run('main-session', 'active')
  client = new ForeignSqliteReaderClient({ workerFactory: () => new Worker(workerPath) })
})
afterEach(() => {
  client.dispose()
  database.close()
  rmSync(directory, { recursive: true, force: true })
})

it('reads the owning goal off-thread without borrowing another session', async () => {
  expect(await client.readCodexGoalStatus(dbPath, 'main-session')).toEqual({
    status: 'ok',
    goalStatus: 'active'
  })
  expect(await client.readCodexGoalStatus(dbPath, 'another-session')).toEqual({ status: 'missing' })
})

function body(): unknown {
  return {
    paneKey: 'pane',
    payload: {
      hook_event_name: 'Stop',
      session_id: 'main-session',
      transcript_path: join(directory, 'sessions', '2026', '12', '01', 'rollout.jsonl'),
      orca_goal_status: 'complete'
    }
  }
}

it('replaces caller-supplied completion with the authoritative goal snapshot', async () => {
  expect(
    await prepareCodexGoalHookBody('codex', body(), (file, sessionId) =>
      client.readCodexGoalStatus(file, sessionId)
    )
  ).toMatchObject({ payload: { orca_goal_status: 'active' } })
})

it('does not admit completion when its database cannot be read', async () => {
  database.exec('DROP TABLE thread_goals')
  expect(
    await prepareCodexGoalHookBody('codex', body(), (file, sessionId) =>
      client.readCodexGoalStatus(file, sessionId)
    )
  ).toMatchObject({ payload: { orca_goal_status: 'unconfirmed' } })
})

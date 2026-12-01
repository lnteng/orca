import { existsSync } from 'node:fs'
import type { CodexGoalReadResult } from '../../shared/codex-thread-goal-status'
import type { AgentHookSource } from '../../shared/agent-hook-listener/transport/agent-hook-relay'
import { prepareCodexGoalHookBody as prepareGoalBody } from '../../shared/agent-hook-listener/providers/codex/codex-goal-hook-body'
import { stat } from 'node:fs/promises'
import type { Worker } from 'node:worker_threads'
import { spawnWorkerThread } from '../worker-threads/worker-thread-spawn'
import { currentWorkerEntryLayout } from '../worker-threads/worker-thread-entry-path'
import type { CursorDesktopProfileReadResult } from './cursor-profile-result'
import { ForeignSqliteReaderClient } from './foreign-sqlite-reader-client'
import { resolveForeignSqliteReaderEntryPath } from './foreign-sqlite-reader-entry-path'
import type { BinderSessionRow, OpenCodeSessionCursor } from './opencode-binder-sessions-result'
import type {
  OpenCodePromptFailureQuery,
  OpenCodePromptFailureResult
} from './opencode-prompt-failure-result'

declare const __ORCA_FOREIGN_SQLITE_READER_SOURCE__: string

function defaultWorkerFactory(): Worker {
  if (typeof __ORCA_FOREIGN_SQLITE_READER_SOURCE__ === 'string') {
    return spawnWorkerThread(__ORCA_FOREIGN_SQLITE_READER_SOURCE__, { eval: true })
  }
  const workerPath = resolveForeignSqliteReaderEntryPath(currentWorkerEntryLayout(__dirname))
  if (!existsSync(workerPath)) {
    throw new Error(`Foreign SQLite reader entry not found: ${workerPath}`)
  }
  return spawnWorkerThread(workerPath)
}

let sharedClient: ForeignSqliteReaderClient | null = null

function getSharedClient(): ForeignSqliteReaderClient {
  sharedClient ??= new ForeignSqliteReaderClient({ workerFactory: defaultWorkerFactory })
  return sharedClient
}

export function readCursorDesktopProfile(dbPath: string): Promise<CursorDesktopProfileReadResult> {
  return getSharedClient().readCursorProfile(dbPath)
}

export function readCodexThreadGoalStatus(
  dbPath: string,
  sessionId: string
): Promise<CodexGoalReadResult> {
  return getSharedClient().readCodexGoalStatus(dbPath, sessionId)
}

export function prepareCodexGoal(source: AgentHookSource, body: unknown): Promise<unknown> {
  return prepareGoalBody(source, body, readCodexThreadGoalStatus)
}

export function readOpenCodePromptFailure(
  query: OpenCodePromptFailureQuery
): Promise<OpenCodePromptFailureResult> {
  return getSharedClient().readOpenCodePromptFailure(query)
}

/** Return oldest-first rows after cursor; unreadable or unavailable readers answer []. */
export async function readOpenCodeBinderSessions(
  dbPath: string,
  cursor: OpenCodeSessionCursor
): Promise<BinderSessionRow[]> {
  try {
    // Skip absent stores before waking a worker on every binder poll.
    await stat(dbPath)
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === 'ENOENT' || error.code === 'ENOTDIR')
    ) {
      return []
    }
    // Other stat failures still go through worker error reporting and its fresh open.
  }
  return getSharedClient().readOpenCodeBinderSessions(dbPath, cursor)
}

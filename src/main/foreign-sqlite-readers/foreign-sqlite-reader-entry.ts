import { parentPort } from 'node:worker_threads'
import SyncDatabase from '../sqlite/sync-database'
import type { CodexGoalReadResult } from '../../shared/codex-thread-goal-status'
import { handleOpenCodeSqliteRequest } from '../ai-vault/scanners/opencode/reader-transport/session-scanner-opencode-sqlite-dispatch'
import type { OpenCodeSqliteWorkerRequest } from '../ai-vault/scanners/opencode/reader-transport/session-scanner-opencode-sqlite-worker-protocol'
import { handleForeignSqliteReaderRequest } from './foreign-sqlite-reader-dispatch'
import type {
  ForeignSqliteReaderRequest,
  ForeignSqliteReaderResponse
} from './foreign-sqlite-reader-protocol'

// Keep OpenCode dispatch separate because SSH/WSL relays bundle it without the other readers.

if (!parentPort) {
  throw new Error('Foreign SQLite reader worker must run with a parent port.')
}
const port = parentPort

type ReaderRequest = OpenCodeSqliteWorkerRequest | ForeignSqliteReaderRequest

function isOpenCodeRequest(request: ReaderRequest): request is OpenCodeSqliteWorkerRequest {
  return (
    request.kind === 'list' ||
    request.kind === 'parse' ||
    request.kind === 'capture' ||
    request.kind === 'native-page' ||
    request.kind === 'native-signal' ||
    request.kind === 'fork-coverage'
  )
}

function readGoal(dbPath: string, sessionId: string): CodexGoalReadResult {
  const database = new SyncDatabase(dbPath, {
    readonly: true,
    fileMustExist: true,
    timeout: 100
  })
  try {
    const row = database
      .prepare('SELECT status FROM thread_goals WHERE thread_id = ?')
      .get(sessionId)
    if (!row) {
      return { status: 'missing' }
    }
    return typeof row.status === 'string'
      ? { status: 'ok', goalStatus: row.status }
      : { status: 'error' }
  } finally {
    database.close()
  }
}

function handle(request: ReaderRequest): Promise<ForeignSqliteReaderResponse> {
  return isOpenCodeRequest(request)
    ? handleOpenCodeSqliteRequest(request)
    : Promise.resolve(handleForeignSqliteReaderRequest(request, readGoal))
}

port.on('message', (request: ReaderRequest) => {
  void handle(request).then((response) => {
    try {
      port.postMessage(response)
    } catch {
      // Reply with a serialization failure instead of leaving the client waiting for its timeout.
      port.postMessage({
        id: request.id,
        ok: false,
        error: 'Foreign SQLite reader result could not be serialized.'
      })
    }
  })
})

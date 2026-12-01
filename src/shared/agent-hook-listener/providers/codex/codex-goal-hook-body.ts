import { stat } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join } from 'node:path'
import type { AgentHookSource } from '../../transport/agent-hook-relay'
import type { CodexGoalReadResult } from '../../../codex-thread-goal-status'
import { record } from './codex-rollout-jsonl-cursor'

export function isCodexGoalStop(source: AgentHookSource, body: unknown): boolean {
  return source === 'codex' && record(record(body)?.payload)?.hook_event_name === 'Stop'
}

export async function prepareCodexGoalHookBody(
  source: AgentHookSource,
  body: unknown,
  read: (dbPath: string, sessionId: string) => Promise<CodexGoalReadResult>
): Promise<unknown> {
  const envelope = record(body)
  const payload = record(envelope?.payload)
  if (source !== 'codex' || !envelope || !payload || payload.hook_event_name !== 'Stop') {
    return body
  }
  const transcriptPath = payload.transcript_path
  const sessionId = payload.session_id
  let goalStatus: string | undefined
  if (
    typeof transcriptPath === 'string' &&
    typeof sessionId === 'string' &&
    isAbsolute(transcriptPath) &&
    extname(transcriptPath) === '.jsonl'
  ) {
    const sessionsDirectory = dirname(dirname(dirname(dirname(transcriptPath))))
    if (basename(sessionsDirectory) === 'sessions') {
      const dbPath = join(dirname(sessionsDirectory), 'goals_1.sqlite')
      try {
        await stat(dbPath)
        const result = await read(dbPath, sessionId)
        goalStatus =
          result.status === 'ok'
            ? result.goalStatus
            : result.status === 'error'
              ? 'unconfirmed'
              : undefined
      } catch (error) {
        const missing =
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          (error.code === 'ENOENT' || error.code === 'ENOTDIR')
        if (!missing) {
          goalStatus = 'unconfirmed'
        }
      }
    }
  }
  return { ...envelope, payload: { ...payload, orca_goal_status: goalStatus } }
}

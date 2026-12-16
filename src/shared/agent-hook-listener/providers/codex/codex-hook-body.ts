import { stat } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join } from 'node:path'
import type { AgentHookSource } from '../../transport/agent-hook-relay'
import type { CodexGoalReadResult } from '../../../codex-thread-goal-status'
import { record } from './codex-rollout-jsonl-format'
import { readCodexPermissionReviewer } from './codex-permission-reviewer'
import { parseAgentHookJson } from '../../request-body'
import { readFirstString } from '../../interactive-tool'

function codexEnvelope(source: AgentHookSource, body: unknown) {
  const envelope = source === 'codex' ? record(body) : undefined
  if (!envelope) {
    return undefined
  }
  let value = envelope.payload
  if (typeof value === 'string') {
    try {
      value = parseAgentHookJson(value)
    } catch {
      return undefined
    }
  }
  const payload = record(value)
  if (!payload) {
    return undefined
  }
  const event =
    readFirstString(envelope, ['hook_event_name', 'hookEventName', 'hook_type', 'hookType']) ??
    payload.hook_event_name ??
    payload.hookEventName
  return { envelope, payload, event }
}

export function needsCodexHookPreparation(source: AgentHookSource, body: unknown): boolean {
  const event = codexEnvelope(source, body)?.event
  return event === 'Stop' || event === 'PermissionRequest'
}

export async function prepareCodexHookBody(
  source: AgentHookSource,
  body: unknown,
  read: (dbPath: string, sessionId: string) => Promise<CodexGoalReadResult>
): Promise<unknown> {
  const parsed = codexEnvelope(source, body)
  if (!parsed) {
    return body
  }
  const { envelope, payload, event } = parsed
  if (event === 'PermissionRequest') {
    const reviewer = await readCodexPermissionReviewer(
      payload.transcript_path ?? payload.transcriptPath
    )
    return { ...envelope, payload: { ...payload, orca_approval_reviewer: reviewer } }
  }
  if (event !== 'Stop') {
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

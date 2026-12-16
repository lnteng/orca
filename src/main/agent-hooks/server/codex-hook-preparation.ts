import { preparePendingGrokResultDiscovery } from '../../../shared/agent-hook-listener/grok-result-discovery'
import {
  pollCodexTranscriptStatusWithGoal,
  readCodexTranscriptPoll,
  type CodexTranscriptPollReads
} from '../../../shared/agent-hook-listener/providers/codex/codex-transcript-poll'
import type { AgentHookEventPayload } from '../../../shared/agent-hook-listener/listener-event'
import type { HookListenerState } from '../../../shared/agent-hook-listener/listener-state'
import {
  needsCodexHookPreparation,
  prepareCodexHookBody
} from '../../../shared/agent-hook-listener/providers/codex/codex-hook-body'
import type { AgentHookSource } from '../../../shared/agent-hook-listener/transport/agent-hook-relay'
import { readCodexThreadGoalStatus } from '../../foreign-sqlite-readers/foreign-sqlite-reader-spawn'

export function prepareCodexHookForServer(
  source: AgentHookSource,
  body: unknown
): Promise<unknown> | unknown {
  return needsCodexHookPreparation(source, body)
    ? prepareCodexHookBody(source, body, readCodexThreadGoalStatus)
    : body
}

export function pollCodexTranscriptWithServerGoal(
  state: HookListenerState,
  original: AgentHookEventPayload,
  body: unknown,
  env: string,
  codexReads: CodexTranscriptPollReads
): Promise<AgentHookEventPayload | undefined> {
  return pollCodexTranscriptStatusWithGoal(state, original, body, env, codexReads, (stop) =>
    prepareCodexHookBody('codex', stop, readCodexThreadGoalStatus)
  )
}

export function isAssistantMessageRetryStale(
  state: HookListenerState,
  original: AgentHookEventPayload,
  requireExactOriginal: boolean
): AgentHookEventPayload | null {
  const current = state.lastStatusByPaneKey.get(original.paneKey)
  if (
    !current ||
    (requireExactOriginal && current !== original) ||
    current.payload.agentType !== original.payload.agentType ||
    current.payload.prompt !== original.payload.prompt ||
    current.payload.lastAssistantMessage
  ) {
    return null
  }
  return current
}

export function runGrokResultDiscoveryRetry(
  source: AgentHookSource,
  body: unknown,
  isActive: () => boolean,
  onReady: () => Promise<void>,
  onError: (err: unknown) => void
): boolean {
  const discovery = preparePendingGrokResultDiscovery(source, body)
  if (!discovery) {
    return false
  }
  void discovery.then(() => (isActive() ? onReady() : undefined)).catch(onError)
  return true
}

export function armAssistantMessageRetryTimer(
  timers: Map<string, ReturnType<typeof setTimeout>>,
  paneKey: string,
  delayMs: number,
  run: () => Promise<void>,
  onError: (err: unknown) => void
): void {
  const timer = setTimeout(() => {
    timers.delete(paneKey)
    void run().catch(onError)
  }, delayMs)
  timers.set(paneKey, timer)
  timer.unref?.()
}

export function runCodexTranscriptPollRead<T extends { source: AgentHookSource }>(
  state: HookListenerState,
  paneKey: string,
  poll: T,
  peek: () => T | undefined,
  owns: (candidate: T) => boolean,
  apply: (owner: T, reads: CodexTranscriptPollReads) => Promise<void>
): Promise<void> {
  return readCodexTranscriptPoll(state, paneKey).then(async (reads) => {
    const current = peek()
    const owner = owns(poll) ? poll : current?.source === 'codex' && owns(current) ? current : null
    try {
      if (owner) {
        await apply(owner, reads)
      }
    } finally {
      reads.batch.release()
    }
  })
}

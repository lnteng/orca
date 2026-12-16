import { readCodexGoalTurnState } from '../../../codex-thread-goal-status'
import { isAskUserQuestionTool } from '../../../agent-status/lifecycle/agent-question-answered-intent'
import type { AgentMainAgentStatus } from '../../../agent-status/lifecycle/main-agent-status'
import type { ParsedAgentStatusPayload } from '../../../agent-status/contracts/agent-status-types'
import { CODEX_ASYNC_QUESTION_TOOL } from '../../../native-chat/input/questions/codex-async-question-input'
import { mainAgentTurnInterrupted } from '../../../agent-status/lifecycle/agent-lead-status-fold'
import type { CodexLeadTurnState } from '../../main-agent-turn-state'

/** The root state a Codex hook event implies; auto-allowed request_user_input still blocks on PreToolUse (Codex 0.145+). */
export function codexHookEventState(
  eventName: unknown,
  toolName: string | undefined
): CodexLeadTurnState['state'] | undefined {
  switch (eventName) {
    case 'Stop':
    case 'Interrupt':
    case 'SessionStart':
      return 'done'
    case 'PermissionRequest':
      return 'waiting'
    case 'PreToolUse':
      return isAskUserQuestionTool(toolName) ? 'waiting' : 'working'
    case 'UserPromptSubmit':
    case 'PostToolUse':
      return 'working'
    default:
      return undefined
  }
}

export function codexLeadStateForHookEvent(
  eventName: string | undefined,
  normalizedState?: ParsedAgentStatusPayload['state'],
  toolName?: string,
  hostLeadState?: AgentMainAgentStatus['state']
): CodexLeadTurnState['state'] | undefined {
  // Preserve execution-host reviewer ownership; event names alone would turn every relayed approval into waiting.
  if (eventName === 'PermissionRequest' && normalizedState === 'working') {
    return 'working'
  }
  // The execution host tracks Codex's async questions; its waiting lead outlasts the events around it.
  // An approval can cover the question and the tool name outlive it, so trust it only without that lead.
  if (
    normalizedState === 'waiting' &&
    (hostLeadState ? hostLeadState === 'waiting' : toolName === CODEX_ASYNC_QUESTION_TOOL)
  ) {
    return 'waiting'
  }
  return codexHookEventState(eventName, toolName)
}

export function resolvePreparedCodexPermissionState<T extends ParsedAgentStatusPayload['state']>(
  hookPayload: Record<string, unknown>,
  stateName: T,
  fallback: () => T
): T | 'working' {
  if ('orca_approval_reviewer' in hookPayload) {
    return hookPayload.orca_approval_reviewer === 'user' ? stateName : 'working'
  }
  return fallback()
}

export function resolveCodexStopGoalTurnState(
  eventName: unknown,
  previousLead: CodexLeadTurnState | undefined,
  turnId: string | undefined,
  hookPayload: Record<string, unknown>
) {
  if (eventName !== 'Stop') {
    return undefined
  }
  const stoppedSameTurn =
    previousLead?.state === 'done' &&
    (mainAgentTurnInterrupted(previousLead) || previousLead.outcome === 'superseded') &&
    (turnId === undefined || turnId === previousLead.turnId)
  return stoppedSameTurn ? undefined : readCodexGoalTurnState(hookPayload['orca_goal_status'])
}

import { isAskUserQuestionTool } from '../../../agent-status/lifecycle/agent-question-answered-intent'
import type { ParsedAgentStatusPayload } from '../../../agent-status/contracts/agent-status-types'
import { CODEX_ASYNC_QUESTION_TOOL } from '../../../native-chat/input/questions/codex-async-question-input'
import type { CodexLeadTurnState } from '../../main-agent-turn-state'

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
  toolName?: string
): CodexLeadTurnState['state'] | undefined {
  if (eventName === 'PermissionRequest' && normalizedState === 'working') {
    return 'working'
  }
  if (normalizedState === 'waiting' && toolName === CODEX_ASYNC_QUESTION_TOOL) {
    return 'waiting'
  }
  return codexHookEventState(eventName, toolName)
}

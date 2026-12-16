import type { AgentTurnOutcome } from './agent-status/lifecycle/agent-turn-outcome'

export type CodexGoalReadResult =
  | { status: 'ok'; goalStatus: string }
  | { status: 'missing' }
  | { status: 'error' }

export function parseCodexGoalReadResult(value: unknown): CodexGoalReadResult | null {
  if (typeof value !== 'object' || value === null || !('status' in value)) {
    return null
  }
  if (value.status === 'missing' || value.status === 'error') {
    return { status: value.status }
  }
  return value.status === 'ok' && 'goalStatus' in value && typeof value.goalStatus === 'string'
    ? { status: 'ok', goalStatus: value.goalStatus }
    : null
}

type CodexGoalTurnState = {
  state: 'working' | 'waiting' | 'done'
  outcome?: AgentTurnOutcome
}

export function readCodexGoalTurnState(status: unknown): CodexGoalTurnState | undefined {
  switch (status) {
    case undefined:
      return undefined
    case 'active':
      return { state: 'working' }
    case 'paused':
      return { state: 'done', outcome: 'cancellation' }
    case 'blocked':
    case 'usage_limited':
    case 'budget_limited':
      return { state: 'waiting' }
    case 'complete':
      return { state: 'done', outcome: 'success' }
    default:
      return { state: 'done', outcome: 'unconfirmed' }
  }
}

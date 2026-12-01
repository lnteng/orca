import { describe, expect, it } from 'vitest'
import { isNotificationSourceEnabled } from './notification-source-gate'
import type { AgentTurnOutcome } from '../agent-status/lifecycle/agent-turn-outcome'

const settings = {
  enabled: true,
  agentTaskComplete: true,
  agentNeedsInput: true,
  terminalBell: false
}

describe('automatic notification eligibility', () => {
  it('does not restore bell banners from a legacy enabled bell preference', () => {
    expect(
      isNotificationSourceEnabled({ ...settings, terminalBell: true }, 'terminal-bell', 'done')
    ).toBe(false)
  })

  it('does not announce working or unidentified activity as completion', () => {
    expect(isNotificationSourceEnabled(settings, 'agent-task-complete', 'working')).toBe(false)
    expect(isNotificationSourceEnabled(settings, 'agent-task-complete', undefined)).toBe(false)
    expect(isNotificationSourceEnabled(settings, 'agent-task-complete', 'done')).toBe(true)
    expect(isNotificationSourceEnabled(settings, 'agent-task-complete', 'waiting')).toBe(true)
    expect(isNotificationSourceEnabled(settings, 'agent-task-complete', 'blocked')).toBe(true)
  })

  it('does not announce unsuccessful or unconfirmed ends as completion', () => {
    const outcomes: AgentTurnOutcome[] = [
      'failure',
      'interruption',
      'cancellation',
      'superseded',
      'unconfirmed'
    ]
    for (const outcome of outcomes) {
      expect(
        isNotificationSourceEnabled(settings, 'agent-task-complete', 'done', {
          agentTurnOutcome: outcome
        })
      ).toBe(false)
    }
    expect(
      isNotificationSourceEnabled(settings, 'agent-task-complete', 'done', {
        agentTurnOutcome: 'success'
      })
    ).toBe(true)
  })

  it('does not announce a child finish while the main task is still working', () => {
    expect(
      isNotificationSourceEnabled(settings, 'agent-task-complete', 'done', {
        agentMainState: 'working'
      })
    ).toBe(false)
    expect(
      isNotificationSourceEnabled(settings, 'agent-task-complete', 'waiting', {
        agentMainState: 'working'
      })
    ).toBe(true)
  })

  it('rejects unrelated automatic sources without disabling the explicit test action', () => {
    expect(isNotificationSourceEnabled(settings, 'custom', 'done')).toBe(false)
    expect(isNotificationSourceEnabled(settings, 'test', undefined)).toBe(true)
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHookListenerState, type HookListenerState } from '../listener-state'
import { normalizeHookPayload } from './normalize-hook-payload'
import { PANE_KEY } from './agent-hook-listener-test-harness'

describe('Codex goal-aware task completion', () => {
  let state: HookListenerState
  let home: string
  let transcriptPath: string
  let goalStatus: string | undefined

  beforeEach(() => {
    state = createHookListenerState()
    home = mkdtempSync(join(tmpdir(), 'codex-goal-hooks-'))
    const dayDirectory = join(home, 'sessions', '2026', '11', '24')
    mkdirSync(dayDirectory, { recursive: true })
    transcriptPath = join(dayDirectory, 'rollout-main.jsonl')
    writeFileSync(
      transcriptPath,
      `${JSON.stringify({
        type: 'session_meta',
        payload: { id: 'main-session', source: 'cli' }
      })}\n`
    )
    goalStatus = undefined
    post('UserPromptSubmit')
  })

  afterEach(() => {
    rmSync(home, { recursive: true, force: true })
  })

  function post(eventName: string, turnId = 'main-turn'): ReturnType<typeof normalizeHookPayload> {
    return normalizeHookPayload(
      state,
      'codex',
      {
        paneKey: PANE_KEY,
        payload: {
          hook_event_name: eventName,
          session_id: 'main-session',
          turn_id: turnId,
          transcript_path: transcriptPath,
          prompt: 'Finish the goal',
          orca_goal_status: goalStatus
        }
      },
      'production'
    )
  }

  function setGoal(status: string): void {
    goalStatus = status
  }

  it('keeps the goal running across reply ends and finishes only after the goal completes', () => {
    setGoal('active')
    expect(post('Stop')?.payload.state).toBe('working')
    setGoal('complete')
    expect(post('Stop')?.payload.state).toBe('done')
  })

  it('requests human attention when a goal is blocked or has exhausted its budget', () => {
    for (const status of ['blocked', 'usage_limited', 'budget_limited']) {
      setGoal(status)
      expect(post('Stop')?.payload.state).toBe('waiting')
    }
  })

  it('does not report a paused goal as a successful finish', () => {
    setGoal('paused')
    expect(post('Stop')?.payload.mainAgent?.outcome).toBe('cancellation')
  })

  it('does not claim completion when the goal store cannot be read', () => {
    setGoal('unconfirmed')
    expect(post('Stop')?.payload.mainAgent?.outcome).toBe('unconfirmed')
  })

  it('does not let a delayed goal stop resurrect a cancelled turn', () => {
    setGoal('active')
    expect(post('Interrupt')?.payload.mainAgent?.outcome).toBe('cancellation')
    expect(post('Stop')?.payload.state).toBe('done')
    setGoal('complete')
    expect(post('Stop')?.payload.mainAgent?.outcome).toBe('cancellation')
    expect(post('Stop', 'replacement-turn')?.payload.mainAgent?.outcome).toBe('success')
  })
})

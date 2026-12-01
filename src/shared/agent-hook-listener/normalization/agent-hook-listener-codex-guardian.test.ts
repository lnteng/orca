import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHookListenerState, type HookListenerState } from '../listener-state'
import { normalizeHookPayload } from './normalize-hook-payload'
import { PANE_KEY } from './agent-hook-listener-test-harness'

describe('Codex guardian approval hooks', () => {
  let state: HookListenerState
  let directory: string
  let mainTranscriptPath: string
  let guardianTranscriptPath: string

  beforeEach(() => {
    state = createHookListenerState()
    directory = mkdtempSync(join(tmpdir(), 'codex-guardian-hooks-'))
    mainTranscriptPath = join(directory, 'rollout-main.jsonl')
    guardianTranscriptPath = join(directory, 'rollout-guardian.jsonl')
    writeFileSync(
      mainTranscriptPath,
      `${JSON.stringify({
        type: 'session_meta',
        payload: { id: 'main-session', source: 'cli' }
      })}\n`
    )
    writeFileSync(
      guardianTranscriptPath,
      `${JSON.stringify({
        type: 'session_meta',
        payload: {
          id: 'guardian-session',
          parent_thread_id: 'main-session',
          source: { subagent: { other: 'guardian' } }
        }
      })}\n`
    )
    post({
      hook_event_name: 'UserPromptSubmit',
      session_id: 'main-session',
      turn_id: 'main-turn',
      transcript_path: mainTranscriptPath,
      prompt: 'Finish the implementation'
    })
  })

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  function post(payload: Record<string, unknown>): ReturnType<typeof normalizeHookPayload> {
    return normalizeHookPayload(state, 'codex', { paneKey: PANE_KEY, payload }, 'production')
  }

  it.each([
    'SessionStart',
    'UserPromptSubmit',
    'PermissionRequest',
    'PreToolUse',
    'PostToolUse',
    'Stop',
    'Interrupt'
  ])('does not publish %s from the guardian as main-agent activity', (eventName) => {
    expect(
      post({
        hook_event_name: eventName,
        session_id: 'guardian-session',
        turn_id: 'guardian-turn',
        transcript_path: guardianTranscriptPath,
        tool_name: 'Bash',
        prompt: 'Review the command permission'
      })
    ).toBeNull()

    const working = post({
      hook_event_name: 'PostToolUse',
      session_id: 'main-session',
      turn_id: 'main-turn',
      transcript_path: mainTranscriptPath,
      tool_name: 'Bash'
    })
    expect(working?.payload.state).toBe('working')
    expect(working?.providerSession?.id).toBe('main-session')

    const completed = post({
      hook_event_name: 'Stop',
      session_id: 'main-session',
      turn_id: 'main-turn',
      transcript_path: mainTranscriptPath
    })
    expect(completed?.payload.state).toBe('done')
    expect(completed?.providerSession?.id).toBe('main-session')
  })
})

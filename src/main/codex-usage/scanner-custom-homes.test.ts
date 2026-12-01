import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type * as NodeOs from 'node:os'
import { join } from 'node:path'

const { homedirMock } = vi.hoisted(() => ({
  homedirMock: vi.fn<() => string>()
}))

vi.mock('node:os', async () => ({
  ...(await vi.importActual<typeof NodeOs>('node:os')),
  homedir: homedirMock
}))

import { scanCodexUsageFiles } from './scanner'

const originalCodexHome = process.env.CODEX_HOME
const originalUserData = process.env.ORCA_USER_DATA_PATH
let root: string

function writeUsage(path: string, sessionId: string, timestamp: string, totalTokens: number): void {
  writeFileSync(
    path,
    [
      JSON.stringify({ type: 'session_meta', payload: { id: sessionId, cwd: root } }),
      JSON.stringify({
        timestamp,
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            model: 'gpt-5-codex',
            total_token_usage: {
              input_tokens: totalTokens,
              cached_input_tokens: 0,
              output_tokens: 0,
              reasoning_output_tokens: 0,
              total_tokens: totalTokens
            }
          }
        }
      }),
      ''
    ].join('\n')
  )
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-custom-token-homes-'))
  homedirMock.mockReturnValue(root)
  process.env.ORCA_USER_DATA_PATH = join(root, 'orca')
  process.env.CODEX_HOME = join(root, 'custom-codex')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  if (originalCodexHome === undefined) {
    delete process.env.CODEX_HOME
  } else {
    process.env.CODEX_HOME = originalCodexHome
  }
  if (originalUserData === undefined) {
    delete process.env.ORCA_USER_DATA_PATH
  } else {
    process.env.ORCA_USER_DATA_PATH = originalUserData
  }
})

it('includes Ark and custom-home consumption without recounting copied usage', async () => {
  const arkSessions = join(root, '.codex-ark', 'sessions')
  const customSessions = join(root, 'custom-codex', 'sessions')
  mkdirSync(arkSessions, { recursive: true })
  mkdirSync(customSessions, { recursive: true })
  const arkLog = join(arkSessions, 'ark.jsonl')
  writeUsage(arkLog, 'ark-session', '2026-12-01T12:00:00.000Z', 42)
  writeUsage(join(customSessions, 'custom.jsonl'), 'custom-session', '2026-12-01T12:01:00.000Z', 63)
  copyFileSync(arkLog, join(customSessions, 'ark-copy.jsonl'))

  const result = await scanCodexUsageFiles([], [])
  expect(result.dailyAggregates).toEqual([
    expect.objectContaining({ totalTokens: 105, inputTokens: 105, eventCount: 2 })
  ])
})

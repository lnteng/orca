// @vitest-environment happy-dom
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AppState } from '../../store/types'

vi.mock('../../store', () => ({
  useAppStore: (selector: (state: Partial<AppState>) => unknown) =>
    selector({
      claudeUsageScanState: null,
      codexUsageScanState: null,
      openCodeUsageScanState: null,
      museUsageScanState: null,
      codexUsageScope: 'orca',
      codexUsageRange: '7d'
    })
}))

import { useLocalTokenUsage } from './use-local-token-usage'

const originalApi = Object.getOwnPropertyDescriptor(window, 'api')

function installUsageApis(enabled: boolean, scanError: string | null = null): void {
  const scanState = {
    enabled,
    lastScanCompletedAt: 123,
    lastScanError: scanError
  }
  const provider = {
    getScanState: async () => scanState,
    getDaily: async (args: { scope: string; range: string }) => {
      if (!enabled || args.scope !== 'all' || args.range !== 'all') {
        throw new Error('Usage must query enabled trackers with all-local, all-time scope')
      }
      return [
        {
          day: '2026-12-01',
          inputTokens: 100,
          cachedInputTokens: 40,
          outputTokens: 20,
          reasoningOutputTokens: 10,
          totalTokens: 120
        }
      ]
    }
  }
  const claude = {
    ...provider,
    getDaily: async (args: { scope: string; range: string }) => {
      await provider.getDaily(args)
      return [
        {
          day: '2026-12-01',
          inputTokens: 10,
          outputTokens: 20,
          cacheReadTokens: 30,
          cacheWriteTokens: 40
        }
      ]
    }
  }
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      claudeUsage: claude,
      codexUsage: provider,
      openCodeUsage: provider,
      museUsage: provider
    }
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 1, 10))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  if (originalApi) {
    Object.defineProperty(window, 'api', originalApi)
  } else {
    Reflect.deleteProperty(window, 'api')
  }
})

it('keeps local totals independent of the Stats workspace and range filters', async () => {
  installUsageApis(true)
  const view = renderHook(() => useLocalTokenUsage())
  await waitFor(() => expect(view.result.current.loading).toBe(false))
  expect(view.result.current).toEqual({
    totals: { today: 460, last7Days: 460, allTime: 460 },
    loading: false,
    error: false,
    updatedAt: 123
  })
})

it('does not report scan failures as zero consumption', async () => {
  installUsageApis(true, 'Usage log is unreadable')
  const view = renderHook(() => useLocalTokenUsage())
  await waitFor(() => expect(view.result.current.loading).toBe(false))
  expect(view.result.current).toEqual({
    totals: null,
    loading: false,
    error: true,
    updatedAt: null
  })
})

it('leaves disabled trackers disabled and does not scan their logs', async () => {
  installUsageApis(false)
  const view = renderHook(() => useLocalTokenUsage())
  await waitFor(() => expect(view.result.current.loading).toBe(false))
  expect(view.result.current).toEqual({
    totals: null,
    loading: false,
    error: false,
    updatedAt: null
  })
})

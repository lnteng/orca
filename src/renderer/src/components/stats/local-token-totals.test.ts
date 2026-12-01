import { describe, expect, it } from 'vitest'
import type { CodexUsageDailyPoint } from '../../../../shared/agent-usage/analytics/codex-usage-types'
import type { UsageDailyInput } from './usage-overview-daily-series'
import { getLocalTokenTotals } from './local-token-totals'

function codexDay(day: string, totalTokens: number): CodexUsageDailyPoint {
  return {
    day,
    inputTokens: totalTokens,
    cachedInputTokens: 0,
    outputTokens: 0,
    reasoningOutputTokens: 0,
    totalTokens
  }
}

describe('local token totals', () => {
  const input: UsageDailyInput = {
    claude: {
      daily: [
        {
          day: '2026-12-01',
          inputTokens: 100,
          outputTokens: 20,
          cacheReadTokens: 40,
          cacheWriteTokens: 10
        }
      ]
    },
    codex: {
      daily: [
        codexDay('2026-10-01', 200),
        codexDay('2026-11-24', 700),
        codexDay('2026-11-25', 300),
        {
          day: '2026-12-01',
          inputTokens: 1_000,
          cachedInputTokens: 400,
          outputTokens: 200,
          reasoningOutputTokens: 50,
          totalTokens: 1_200
        }
      ]
    },
    opencode: { daily: [codexDay('2026-12-01', 90)] },
    muse: { daily: [codexDay('2026-12-01', 60)] }
  }

  it('uses local calendar boundaries and does not add token subsets twice', () => {
    expect(getLocalTokenTotals(input, new Date(2026, 11, 1, 0, 5))).toEqual({
      today: 1_520,
      last7Days: 1_820,
      allTime: 2_720
    })
  })

  it('rolls over today and the seven-day cutoff even without new logs', () => {
    expect(getLocalTokenTotals(input, new Date(2026, 11, 2, 0, 5))).toEqual({
      today: 0,
      last7Days: 1_520,
      allTime: 2_720
    })
  })

  it('reports zero consumption when enabled trackers have no recorded usage', () => {
    expect(
      getLocalTokenTotals({
        claude: { daily: [] },
        codex: { daily: [] },
        opencode: { daily: [] },
        muse: { daily: [] }
      })
    ).toEqual({ today: 0, last7Days: 0, allTime: 0 })
  })
})

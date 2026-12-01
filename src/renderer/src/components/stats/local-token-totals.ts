import {
  buildDailyOverview,
  getRecentUsageDays,
  type UsageDailyInput
} from './usage-overview-daily-series'

export type LocalTokenTotals = {
  today: number
  last7Days: number
  allTime: number
}

export function getLocalTokenTotals(
  input: UsageDailyInput,
  anchorDate = new Date()
): LocalTokenTotals {
  const daily = buildDailyOverview(input)
  const recentDays = getRecentUsageDays(daily, 7, anchorDate)
  return {
    today: recentDays.at(-1)?.totalTokens ?? 0,
    last7Days: recentDays.reduce((total, entry) => total + entry.totalTokens, 0),
    allTime: daily.reduce((total, entry) => total + entry.totalTokens, 0)
  }
}

import { defineFixture } from '../../component-fixtures/component-fixture'
import { LocalTokenUsageDisplay } from './LocalTokenUsageStatusSegment'
import type { LocalTokenUsage } from './use-local-token-usage'

const usage: LocalTokenUsage = {
  totals: { today: 12_345, last7Days: 678_900_000, allTime: 2_350_000_000 },
  loading: false,
  error: false,
  updatedAt: Date.UTC(2026, 11, 1, 2)
}

export const full = defineFixture({
  width: 440,
  render: () => (
    <div className="flex h-6 items-center gap-3 border-t border-border bg-card px-3 text-xs text-muted-foreground">
      <span>Used · Codex 42% ↻</span>
      <LocalTokenUsageDisplay usage={usage} onOpenStats={() => {}} />
    </div>
  )
})

export const compact = defineFixture({
  width: 220,
  render: () => (
    <div className="flex h-6 items-center gap-3 border-t border-border bg-card px-3 text-xs text-muted-foreground">
      <span>↻</span>
      <LocalTokenUsageDisplay usage={usage} compact onOpenStats={() => {}} />
    </div>
  )
})

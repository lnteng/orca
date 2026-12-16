import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { formatTokens as formatUsageTokens } from '../stats/usage-formatters'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useLocalTokenUsage, type LocalTokenUsage } from './use-local-token-usage'

type LocalTokenUsageProps = {
  compact?: boolean
  onOpenStats: () => void
}

const TOTAL_KEYS = ['today', 'last7Days', 'allTime'] as const
const SHORT_LABELS = { today: '1d', last7Days: '7d', allTime: 'all' } as const

export function LocalTokenUsageText({
  usage,
  compact = false
}: {
  usage: LocalTokenUsage
  compact?: boolean
}): React.JSX.Element {
  const localize = useTranslate()
  const locale = useIntlLocale()
  const totals = usage.totals
  if (totals) {
    return (
      <span className="tabular-nums">
        {TOTAL_KEYS.map(
          (key) =>
            `${SHORT_LABELS[key]}:${compact ? '' : ' '}${formatUsageTokens(totals[key], locale)}`
        ).join(compact ? ' ' : ' · ')}
        {usage.error ? ' *' : ''}
      </span>
    )
  }
  return (
    <span>
      {localize('localTokenUsage.unit', 'Tokens')} {usage.loading ? '…' : '—'}
    </span>
  )
}

export function LocalTokenUsageDisplay({
  usage,
  compact = false,
  onOpenStats
}: LocalTokenUsageProps & { usage: LocalTokenUsage }): React.JSX.Element {
  const localize = useTranslate()
  const locale = useIntlLocale()
  const totals = usage.totals
  const labels = {
    today: localize('localTokenUsage.today', 'Today'),
    last7Days: localize('localTokenUsage.last7Days', '7d'),
    allTime: localize('localTokenUsage.allTime', 'All')
  }
  const title = localize('localTokenUsage.title', 'Local tokens')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onOpenStats}
          className="inline-flex shrink-0 items-center gap-2 rounded px-1 py-0.5 text-muted-foreground hover:bg-accent/70 hover:text-foreground"
          aria-label={title}
        >
          <LocalTokenUsageText usage={usage} compact={compact} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6} className="max-w-80">
        <div className="space-y-2">
          <div className="font-medium">{title}</div>
          {totals ? (
            <div className="space-y-1 tabular-nums">
              {TOTAL_KEYS.map((key) => (
                <div key={key} className="flex justify-between gap-6">
                  <span>{labels[key]}</span>
                  <span>{totals[key].toLocaleString(locale)}</span>
                </div>
              ))}
            </div>
          ) : null}
          <p>
            {localize(
              'localTokenUsage.description',
              'This computer’s enabled local log trackers only. Calendar days; 7d includes today. Cached tokens are not counted twice.'
            )}
          </p>
          {usage.error ? (
            <p>
              {localize(
                'localTokenUsage.error',
                'Some logs could not be read. Previous totals may be outdated.'
              )}
            </p>
          ) : totals ? (
            <p>
              {usage.updatedAt === null
                ? localize('auto.components.stats.usageFormatters.notScannedYet', 'Not scanned yet')
                : localize('auto.components.stats.usageFormatters.updatedAt', 'Updated {{time}}', {
                    time: new Date(usage.updatedAt).toLocaleString(locale)
                  })}{' '}
              {localize('localTokenUsage.refresh', '(logs refresh about every 5 minutes)')}
            </p>
          ) : (
            <p>
              {usage.loading
                ? localize('localTokenUsage.loading', 'Reading local usage…')
                : localize(
                    'localTokenUsage.enable',
                    'Click to enable usage tracking in Stats & Usage.'
                  )}
            </p>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}

export function LocalTokenUsageStatusSegment(props: LocalTokenUsageProps): React.JSX.Element {
  const usage = useLocalTokenUsage()
  return <LocalTokenUsageDisplay {...props} usage={usage} />
}

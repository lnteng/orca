import { useEffect, useState } from 'react'
import { useAppStore } from '../../store'
import { getLocalTokenTotals, type LocalTokenTotals } from '../stats/local-token-totals'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'

type LocalUsageScanState = {
  enabled: boolean
  lastScanCompletedAt: number | null
  lastScanError: string | null
}

type LocalUsageApi<Daily> = {
  getScanState: () => Promise<LocalUsageScanState>
  getDaily: (args: { scope: 'all'; range: 'all' }) => Promise<Daily[]>
}

export type LocalTokenUsage = {
  totals: LocalTokenTotals | null
  loading: boolean
  error: boolean
  updatedAt: number | null
}

async function readLocalDaily<Daily>(
  api: LocalUsageApi<Daily>
): Promise<{ daily: Daily[]; enabled: boolean; updatedAt: number | null }> {
  const initial = await api.getScanState()
  if (!initial?.enabled) {
    return { daily: [], enabled: false, updatedAt: null }
  }
  const daily = await api.getDaily({ scope: 'all', range: 'all' })
  const state = await api.getScanState()
  if (!state.enabled) {
    return { daily: [], enabled: false, updatedAt: null }
  }
  if (state.lastScanError) {
    throw new Error(state.lastScanError)
  }
  return { daily, enabled: true, updatedAt: state.lastScanCompletedAt }
}

async function readLocalTokenUsage(): Promise<LocalTokenUsage> {
  const [claude, codex, opencode, muse] = await Promise.all([
    readLocalDaily(window.api.claudeUsage),
    readLocalDaily(window.api.codexUsage),
    readLocalDaily(window.api.openCodeUsage),
    readLocalDaily(window.api.museUsage)
  ])
  const providers = [claude, codex, opencode, muse].filter((provider) => provider.enabled)
  const updatedAt = providers.reduce<number | null>(
    (oldest, provider) =>
      provider.updatedAt === null
        ? oldest
        : oldest === null
          ? provider.updatedAt
          : Math.min(oldest, provider.updatedAt),
    null
  )
  return {
    totals: providers.length > 0 ? getLocalTokenTotals({ claude, codex, opencode, muse }) : null,
    loading: false,
    error: false,
    updatedAt
  }
}

export function useLocalTokenUsage(enabled = true): LocalTokenUsage {
  const claudeEnabled = useAppStore((state) => state.claudeUsageScanState?.enabled)
  const codexEnabled = useAppStore((state) => state.codexUsageScanState?.enabled)
  const openCodeEnabled = useAppStore((state) => state.openCodeUsageScanState?.enabled)
  const museEnabled = useAppStore((state) => state.museUsageScanState?.enabled)
  const [usage, setUsage] = useState<LocalTokenUsage>({
    totals: null,
    loading: true,
    error: false,
    updatedAt: null
  })

  useEffect(() => {
    if (!enabled) {
      return
    }
    let disposed = false
    let refreshing = false
    const refresh = (): void => {
      if (refreshing) {
        return
      }
      refreshing = true
      void readLocalTokenUsage().then(
        (next) => {
          refreshing = false
          if (!disposed) {
            setUsage(next)
          }
        },
        () => {
          refreshing = false
          if (!disposed) {
            setUsage((previous) => ({ ...previous, loading: false, error: true }))
          }
        }
      )
    }
    const stop = installWindowVisibilityInterval({
      run: refresh,
      intervalMs: 60_000,
      slowWhileUnfocused: true
    })
    return () => {
      disposed = true
      stop()
    }
  }, [enabled, claudeEnabled, codexEnabled, openCodeEnabled, museEnabled])

  return usage
}

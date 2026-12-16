import { useAppStore } from '@/store/index'
import { hasVisibleOverlay } from '@/lib/overlay-interaction/visible-overlay'
import { activateWorkspaceTabPaletteResult } from '../search/tabs/workspace-tab-palette-activation'
import { activateSimulatorTabPaletteResult } from '@/lib/simulator/tabs/simulator-tab-palette-activation'
import { activateBrowserPagePaletteResult } from '@/lib/browser/palette/browser-page-palette-activation'
import {
  getActivatableBrowserWorkspaceTab,
  activateBrowserWorkspaceTab
} from '@/lib/browser/workspace/browser-workspace-tab-activation'
import { requestBrowserFocus } from '@/components/browser-pane/host-guest/input/browser-focus'
import { activateAndRevealWorkspace } from '../activation/worktree-activation'
import { activateBrowserTabOnOwner } from './terminal-tab-owner-activation'
import {
  createWorkspacePageHistory,
  currentWorkspacePage,
  resolveVisitedPage,
  type WorkspacePage
} from './workspace-page-history'
import { focusRuntimeTerminalSurface } from '@/runtime/hosted-terminals/mounted-surfaces/mounted-terminal-tab-registry'

let activeStepWorkspacePage: ((direction: 'back' | 'forward') => void) | null = null

export function cycleWorkspacePage(direction: 'back' | 'forward'): void {
  activeStepWorkspacePage?.(direction)
}

function activatePage({ tab, pageId, leafId }: WorkspacePage): 'activated' | 'blocked' | 'failed' {
  const { groupId, contentType, worktreeId, executionHostId, entityId, id: tabId } = tab
  if (contentType === 'simulator') {
    return activateSimulatorTabPaletteResult({ worktreeId, tabId, executionHostId }).status
  }
  if (contentType !== 'browser') {
    const result = activateWorkspaceTabPaletteResult({
      worktreeId,
      groupId,
      contentType,
      tabId,
      entityId,
      executionHostId,
      leafId
    })
    if (result.status === 'activated' && leafId) {
      const state = useAppStore.getState()
      const layout = state.terminalLayoutsByTabId[entityId]
      if (layout && layout.activeLeafId !== leafId) {
        state.setTabLayout(entityId, { ...layout, activeLeafId: leafId })
      }
      focusRuntimeTerminalSurface(entityId, leafId, worktreeId)
    }
    return result.status
  }
  const target = { worktreeId, executionHostId, workspaceId: entityId }
  if (pageId) {
    const result = activateBrowserPagePaletteResult({ ...target, pageId })
    if (result.status !== 'activated') {
      return result.status
    }
    requestBrowserFocus({ pageId, target: result.focusTarget })
  } else {
    if (!getActivatableBrowserWorkspaceTab(target)) {
      return 'failed'
    }
    if (!activateAndRevealWorkspace(worktreeId, { executionHostId })) {
      return 'blocked'
    }
    if (!activateBrowserWorkspaceTab(target)) {
      return 'failed'
    }
  }
  activateBrowserTabOnOwner(worktreeId, tabId, entityId)
  return 'activated'
}

export function registerWorkspacePageHistory(): () => void {
  const history = createWorkspacePageHistory()
  let queued = false
  const record = (): void => history.visit(currentWorkspacePage(useAppStore.getState()))
  record()
  const unsubscribeStore = useAppStore.subscribe((next, previous) => {
    if (
      queued ||
      (next.activeView === previous.activeView &&
        next.activeWorktreeId === previous.activeWorktreeId &&
        next.activeWorkspaceExecutionHostId === previous.activeWorkspaceExecutionHostId &&
        next.activeGroupIdByWorktree === previous.activeGroupIdByWorktree &&
        next.groupsByWorktree === previous.groupsByWorktree &&
        next.unifiedTabsByWorktree === previous.unifiedTabsByWorktree &&
        next.browserTabsByWorktree === previous.browserTabsByWorktree &&
        next.terminalLayoutsByTabId === previous.terminalLayoutsByTabId)
    ) {
      return
    }
    queued = true
    queueMicrotask(() => {
      if (queued) {
        queued = false
        record()
      }
    })
  })
  const step = (direction: 'back' | 'forward'): void => {
    const state = useAppStore.getState()
    if (state.activeView !== 'terminal' || state.activeModal !== 'none' || hasVisibleOverlay()) {
      return
    }
    record()
    history.step(direction, (entry) => {
      const page = resolveVisitedPage(useAppStore.getState(), entry)
      return page ? activatePage(page) : 'failed'
    })
  }
  activeStepWorkspacePage = step
  const unsubscribeShortcut = window.api.ui.onCycleWorkspacePage(step)
  return () => {
    queued = false
    if (activeStepWorkspacePage === step) {
      activeStepWorkspacePage = null
    }
    unsubscribeStore()
    unsubscribeShortcut()
  }
}

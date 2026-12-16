import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AppState } from '@/store/types'
import { collectLeafIds } from '../../../../../shared/workspace-layout/terminal-topology/terminal-pane-layout-tree'

export type WorkspacePage = { tab: Tab; pageId?: string; leafId?: string }

type PageState = Pick<
  AppState,
  | 'activeView'
  | 'activeWorktreeId'
  | 'groupsByWorktree'
  | 'activeGroupIdByWorktree'
  | 'unifiedTabsByWorktree'
  | 'browserTabsByWorktree'
  | 'browserPagesByWorkspace'
  | 'terminalLayoutsByTabId'
  | 'activeWorkspaceExecutionHostId'
>

export function currentWorkspacePage(state: PageState): WorkspacePage | null {
  const owner = state.activeWorktreeId
  if (!owner || state.activeView !== 'terminal') {
    return null
  }
  const group = state.groupsByWorktree[owner]?.find(
    (item) => item.id === state.activeGroupIdByWorktree[owner]
  )
  const tab =
    group &&
    state.unifiedTabsByWorktree[owner]?.find(
      (item) => item.id === group.activeTabId && item.groupId === group.id
    )
  if (
    !tab ||
    (tab.executionHostId &&
      state.activeWorkspaceExecutionHostId &&
      tab.executionHostId !== state.activeWorkspaceExecutionHostId)
  ) {
    return null
  }
  if (tab.contentType === 'browser') {
    const browser = state.browserTabsByWorktree[owner]?.find((item) => item.id === tab.entityId)
    return browser ? { tab, pageId: browser.activePageId ?? undefined } : null
  }
  return {
    tab,
    leafId:
      tab.contentType === 'terminal'
        ? (state.terminalLayoutsByTabId[tab.entityId]?.activeLeafId ?? undefined)
        : undefined
  }
}

export function resolveVisitedPage(state: PageState, page: WorkspacePage): WorkspacePage | null {
  const tab = state.unifiedTabsByWorktree[page.tab.worktreeId]?.find(
    (item) =>
      item.id === page.tab.id &&
      item.entityId === page.tab.entityId &&
      item.executionHostId === page.tab.executionHostId
  )
  if (
    !tab ||
    (page.pageId &&
      !state.browserPagesByWorkspace[tab.entityId]?.some(
        (item) => item.id === page.pageId && item.worktreeId === tab.worktreeId
      )) ||
    (page.leafId &&
      !collectLeafIds(state.terminalLayoutsByTabId[tab.entityId]?.root).includes(page.leafId))
  ) {
    return null
  }
  return { ...page, tab }
}

function samePage(first: WorkspacePage | undefined, second: WorkspacePage): boolean {
  return (
    first?.tab.id === second.tab.id &&
    first.tab.worktreeId === second.tab.worktreeId &&
    first.tab.executionHostId === second.tab.executionHostId &&
    first.pageId === second.pageId &&
    first.leafId === second.leafId
  )
}

export function createWorkspacePageHistory() {
  const pages: WorkspacePage[] = []
  let cursor = -1
  return {
    visit(page: WorkspacePage | null): void {
      if (!page || samePage(pages[cursor], page)) {
        return
      }
      pages.splice(cursor + 1, Infinity, page)
      if (pages.length > 100) {
        pages.shift()
      }
      cursor = pages.length - 1
    },
    step(
      direction: 'back' | 'forward',
      activate: (page: WorkspacePage) => 'activated' | 'blocked' | 'failed'
    ): void {
      const step = direction === 'back' ? -1 : 1
      for (let index = cursor + step; index >= 0 && index < pages.length; index += step) {
        if (samePage(pages[cursor], pages[index])) {
          continue
        }
        const result = activate(pages[index])
        if (result === 'activated') {
          cursor = index
        }
        if (result !== 'failed') {
          return
        }
      }
    }
  }
}

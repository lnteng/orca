import { useCallback, useEffect, useRef } from 'react'
import type { Terminal } from '@xterm/xterm'
import { flushTerminalOutput } from '@/lib/pane-manager/terminal-output/pane-terminal-output-scheduler'
import {
  cancelDeferredScrollRestore,
  getTerminalOutputEpoch
} from '@/lib/pane-manager/terminal-scroll/pane-scroll'
import {
  getTerminalScrollIntentKind,
  markTerminalFollowOutput
} from '@/lib/pane-manager/terminal-scroll/terminal-scroll-intent'
import type { PaneManager } from '@/lib/pane-manager/pane-manager'
import { useAppStore } from '@/store/index'
import { makePaneKey } from '../../../../../../shared/workspace-layout/stable-pane-id'
import { paneIsCoveredByNativeChat } from '../../chat/native-chat-covered-pane'
import { completedCodexResultId, revealCodexResultTail } from './codex-result-viewport'
import {
  captureScrollState,
  type ScrollState
} from '@/lib/pane-manager/terminal-scroll/pane-scroll-snapshot'

type VisibleScrollSnapshot = {
  scrollState: ScrollState
  outputEpoch: number
}

type UseTerminalScrollVisibilityMemoryArgs = {
  tabId: string
  isActiveRef: React.RefObject<boolean>
  terminalManager: PaneManager | null
  managerRef: React.RefObject<PaneManager | null>
  isVisibleRef: React.RefObject<boolean>
  visibleResumeCompleteRef: React.RefObject<boolean>
  paneCount: number
}

type TerminalScrollVisibilityMemory = {
  captureViewportPositions: (useRememberedSnapshots: boolean) => Map<number, ScrollState>
  withSuppressedScrollTracking: (callback: () => void) => void
  applyPendingFollowOutputRequests: () => void
  scheduleFollowOutputIfNeeded: (paneId: number) => void
}

const FOLLOW_OUTPUT_FLUSH_CHARS = 256 * 1024

function runWithSuppressedScrollTracking(
  suppressRef: { current: boolean },
  callback: () => void
): void {
  suppressRef.current = true
  try {
    callback()
  } finally {
    suppressRef.current = false
  }
}

export function useTerminalScrollVisibilityMemory({
  tabId,
  isActiveRef,
  managerRef,
  terminalManager,
  isVisibleRef,
  visibleResumeCompleteRef,
  paneCount
}: UseTerminalScrollVisibilityMemoryArgs): TerminalScrollVisibilityMemory {
  const visibleScrollSnapshotsRef = useRef<Map<number, VisibleScrollSnapshot>>(new Map())
  const suppressScrollTrackingRef = useRef(false)
  const pendingFollowOutputRef = useRef<(() => void) | null>(null)
  const followOutputFrameIdsRef = useRef<number[]>([])

  const captureVisibleScrollSnapshot = useCallback(
    (terminal: Terminal): VisibleScrollSnapshot => ({
      scrollState: captureScrollState(terminal),
      outputEpoch: getTerminalOutputEpoch(terminal)
    }),
    []
  )

  const rememberVisibleScrollSnapshot = useCallback(
    (paneId: number, terminal: Terminal): void => {
      visibleScrollSnapshotsRef.current.set(paneId, captureVisibleScrollSnapshot(terminal))
    },
    [captureVisibleScrollSnapshot]
  )

  const captureViewportPositions = useCallback(
    (useRememberedSnapshots: boolean): Map<number, ScrollState> => {
      const manager = managerRef.current
      if (!manager) {
        return new Map()
      }
      return new Map(
        manager.getPanes().map((pane) => {
          const remembered = visibleScrollSnapshotsRef.current.get(pane.id)
          if (useRememberedSnapshots && remembered) {
            return [pane.id, remembered.scrollState] as const
          }
          const state = captureScrollState(pane.terminal)
          if (!useRememberedSnapshots || !remembered) {
            visibleScrollSnapshotsRef.current.set(pane.id, {
              scrollState: state,
              outputEpoch: getTerminalOutputEpoch(pane.terminal)
            })
          }
          return [pane.id, state] as const
        })
      )
    },
    [managerRef]
  )

  const withSuppressedScrollTracking = useCallback((callback: () => void): void => {
    runWithSuppressedScrollTracking(suppressScrollTrackingRef, callback)
  }, [])

  const applyPendingFollowOutputRequests = useCallback((): void => {
    if (!isVisibleRef.current || !visibleResumeCompleteRef.current) {
      return
    }
    const pending = pendingFollowOutputRef.current
    pendingFollowOutputRef.current = null
    pending?.()
  }, [isVisibleRef, visibleResumeCompleteRef])

  const cancelPendingFollowOutputFrames = useCallback((): void => {
    for (const frameId of followOutputFrameIdsRef.current) {
      cancelAnimationFrame(frameId)
    }
    followOutputFrameIdsRef.current = []
  }, [])

  const scheduleFollowOutputIfNeeded = useCallback(
    (paneId: number): void => {
      const manager = managerRef.current
      const pane = manager?.getActivePane()
      if (!pane || pane.id !== paneId) {
        return
      }
      const key = makePaneKey(tabId, pane.leafId)
      const getResult = (): string | null =>
        completedCodexResultId(useAppStore.getState().agentStatusByPaneKey.get(key))
      const result = getResult()
      const stillFocused = (): boolean =>
        isActiveRef.current &&
        isVisibleRef.current &&
        managerRef.current === manager &&
        manager?.getActivePane()?.terminal === pane.terminal
      if (result !== null && !paneIsCoveredByNativeChat(pane)) {
        const stillCurrent = (): boolean =>
          stillFocused() && !paneIsCoveredByNativeChat(pane) && getResult() === result
        pendingFollowOutputRef.current = () => revealCodexResultTail(pane.terminal, stillCurrent)
        applyPendingFollowOutputRequests()
        return
      }
      pendingFollowOutputRef.current = () => {
        if (!stillFocused()) {
          return
        }
        const previous = visibleScrollSnapshotsRef.current.get(pane.id)
        flushTerminalOutput(pane.terminal, { maxChars: FOLLOW_OUTPUT_FLUSH_CHARS })
        const currentEpoch = getTerminalOutputEpoch(pane.terminal)
        if (currentEpoch > (previous?.outputEpoch ?? 0)) {
          if (getTerminalScrollIntentKind(pane.terminal) === 'followOutput') {
            cancelDeferredScrollRestore(pane.terminal)
            markTerminalFollowOutput(pane.terminal)
            pane.terminal.scrollToBottom()
          }
          rememberVisibleScrollSnapshot(pane.id, pane.terminal)
        }
      }
      if (followOutputFrameIdsRef.current.length > 0) {
        return
      }
      const firstFrameId = requestAnimationFrame(() => {
        followOutputFrameIdsRef.current = followOutputFrameIdsRef.current.filter(
          (frameId) => frameId !== firstFrameId
        )
        const secondFrameId = requestAnimationFrame(() => {
          followOutputFrameIdsRef.current = followOutputFrameIdsRef.current.filter(
            (frameId) => frameId !== secondFrameId
          )
          applyPendingFollowOutputRequests()
        })
        followOutputFrameIdsRef.current.push(secondFrameId)
      })
      followOutputFrameIdsRef.current.push(firstFrameId)
    },
    [
      tabId,
      isActiveRef,
      isVisibleRef,
      managerRef,
      applyPendingFollowOutputRequests,
      rememberVisibleScrollSnapshot
    ]
  )

  useEffect(
    () => () => {
      cancelPendingFollowOutputFrames()
      visibleScrollSnapshotsRef.current.clear()
      pendingFollowOutputRef.current = null
    },
    [terminalManager, cancelPendingFollowOutputFrames]
  )

  useEffect(() => {
    const manager = managerRef.current
    if (!terminalManager || manager !== terminalManager) {
      return
    }
    const panes = manager.getPanes()
    const livePaneIds = new Set(panes.map((pane) => pane.id))
    for (const paneId of visibleScrollSnapshotsRef.current.keys()) {
      if (!livePaneIds.has(paneId)) {
        visibleScrollSnapshotsRef.current.delete(paneId)
      }
    }
  }, [terminalManager, managerRef, paneCount])

  return {
    captureViewportPositions,
    withSuppressedScrollTracking,
    applyPendingFollowOutputRequests,
    scheduleFollowOutputIfNeeded
  }
}

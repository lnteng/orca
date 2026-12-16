import type { Terminal } from '@xterm/xterm'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { agentMainAgentVerdict } from '../../../../../../shared/agent-status/lifecycle/agent-main-agent-verdict'
import { cancelDeferredScrollRestore } from '@/lib/pane-manager/terminal-scroll/pane-scroll'
import {
  enforceTerminalCurrentScrollIntent,
  getTerminalScrollIntentKind,
  markTerminalFollowOutput
} from '@/lib/pane-manager/terminal-scroll/terminal-scroll-intent'
import { deferTerminalGeometryMutationDuringRebuild } from '@/lib/pane-manager/terminal-scroll/terminal-scroll-intent-rebuild'
import {
  requestTerminalBacklogRecovery,
  waitForTerminalOutputParsed
} from '@/lib/pane-manager/terminal-output/pane-terminal-output-scheduler'

export function completedCodexResultId(row: AgentStatusEntry | undefined): string | null {
  if (
    row?.agentType !== 'codex' ||
    row.state !== 'done' ||
    row.sessionBoundary ||
    row.restoredUnconfirmed ||
    (row.mainAgent && row.mainAgent.state !== 'done')
  ) {
    return null
  }
  const verdict = agentMainAgentVerdict(row)
  if (verdict !== null && verdict !== 'success' && verdict !== 'failure') {
    return null
  }
  return JSON.stringify([row.providerSession?.id, row.turnEndedAt ?? row.stateStartedAt])
}

export function revealCodexResultTail(terminal: Terminal, stillCurrent: () => boolean): void {
  if (!stillCurrent()) {
    return
  }
  cancelDeferredScrollRestore(terminal)
  markTerminalFollowOutput(terminal)
  const settle = (): void => {
    if (!stillCurrent() || getTerminalScrollIntentKind(terminal) !== 'followOutput') {
      return
    }
    if (!deferTerminalGeometryMutationDuringRebuild(terminal, 'codex-result-tail', settle)) {
      enforceTerminalCurrentScrollIntent(terminal)
    }
  }
  requestTerminalBacklogRecovery(terminal)
  const parsed = waitForTerminalOutputParsed(terminal, { maxChars: 256 * 1024 })
  settle()
  void parsed.then(settle)
}

import {
  LOCAL_EXECUTION_HOST_ID,
  getConnectionExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { isLocalHookConnectionId } from '../../../../../shared/agent-hook-listener/transport/wsl-hook-relay-contract'
import { isStructuredWorkerHandle } from '../../../../../shared/orchestration/workers/structured-worker-handle'
import { readWorkerTerminalHostScope } from '../../../../../shared/orchestration/workers/worker-terminal-host-scope'
import { sessionIdFromStructuredWorkerIncarnation } from '../../terminal-authority/structured-sessions/structured-worker-identity'
import { dispatchCompletionEpoch } from '../dispatch-context/dispatch-completion-epoch'
import { readWorkerResumeSession } from '../dispatch-context/worker-follow-up-lineage'
import type { OrcaRuntimeService } from '../../../orca-runtime'

export type WorkerHistoryFilter = (
  row: {
    agent: string
    sessionId: string
    executionHostId?: string
    accountWslDistro?: string | null
  },
  structuredSessionId?: string
) => boolean

const createdWorkerSessionsSql = `
  SELECT r.terminal_handle, r.process_incarnation, r.pane_key, r.resume_session, r.host_scope,
         r.release_state, r.created_at
    FROM worker_terminal_resources r
    LEFT JOIN worker_dispatches w ON w.dispatch_id = r.origin_dispatch_id
    LEFT JOIN remote_dispatch_attachments a ON a.dispatch_id = r.origin_dispatch_id
    LEFT JOIN dispatch_contexts d ON d.id = r.origin_dispatch_id
   WHERE r.ownership_state IN ('owned', 'released')
     AND EXISTS (
       SELECT 1 FROM json_each(CASE WHEN json_valid(COALESCE(w.effects,a.effects))
                               THEN COALESCE(w.effects,a.effects) ELSE '[]' END) e
        WHERE e.type = 'object' AND e.value ->> 'kind' = 'terminal' AND e.value ->> 'role' = 'agent'
          AND e.value ->> 'action' = 'created' AND e.value ->> 'id' = r.terminal_handle
          AND (d.follow_up_of_dispatch_id IS NULL OR e.value ->> 'freshAgentSession' = 1)
     )`

type WorkerHistoryRuntime = Pick<
  OrcaRuntimeService,
  'getExistingOrchestrationDb' | 'getExactWorkerProviderSession'
>

export function personalHistoryWorkerFilter(
  runtime: WorkerHistoryRuntime
): WorkerHistoryFilter | undefined {
  try {
    return readWorkerFilter(runtime)
  } catch (error) {
    console.warn('[ai-vault] worker ownership unavailable; keeping personal history visible', error)
    return undefined
  }
}

function readWorkerFilter(runtime: WorkerHistoryRuntime): WorkerHistoryFilter | undefined {
  const rows = runtime.getExistingOrchestrationDb?.()?.db.prepare(createdWorkerSessionsSql).all()
  if (!rows?.length) {
    return undefined
  }
  const chats = new Set<string>()
  const terminals = new Set<string>()
  const key = (host: string, distro: string | null | undefined, agent: string, id: string) =>
    JSON.stringify([host, distro ?? null, agent, id])
  for (const row of rows) {
    const { terminal_handle: handle, process_incarnation: incarnation } = row
    if (typeof handle !== 'string' || typeof incarnation !== 'string') {
      continue
    }
    const scope = readWorkerTerminalHostScope(
      typeof row.host_scope === 'string' ? row.host_scope : null
    )
    if (scope.kind === 'unreadable' || (scope.kind === 'remote' && !scope.targetId)) {
      continue
    }
    const hostId = getConnectionExecutionHostId(scope.kind === 'remote' ? scope.targetId : null)
    const distro =
      scope.kind === 'local' && scope.scope?.kind === 'wsl' ? scope.scope.distro : undefined
    if (isStructuredWorkerHandle(handle)) {
      const id = sessionIdFromStructuredWorkerIncarnation(incarnation)
      if (id && hostId === LOCAL_EXECUTION_HOST_ID && !distro) {
        chats.add(id)
      }
      continue
    }
    const stored = readWorkerResumeSession({
      resume_session: typeof row.resume_session === 'string' ? row.resume_session : null
    })
    if (stored?.captureHostId === hostId) {
      terminals.add(key(hostId, distro, stored.agent, stored.providerSession.id))
    }
    const since = dispatchCompletionEpoch(row.created_at)
    if (since === null || row.release_state === 'released') {
      continue
    }
    const live = runtime.getExactWorkerProviderSession(handle, since)
    if (live && live.processIncarnation === incarnation && live.paneKey === row.pane_key) {
      const host = isLocalHookConnectionId(live.connectionId)
        ? LOCAL_EXECUTION_HOST_ID
        : getConnectionExecutionHostId(live.connectionId ?? null)
      if (host === hostId) {
        terminals.add(key(host, live.wslDistro ?? distro, live.agent, live.providerSession.id))
      }
    }
  }
  if (!chats.size && !terminals.size) {
    return undefined
  }
  return (row, chatId) => {
    const host = row.executionHostId ?? LOCAL_EXECUTION_HOST_ID
    return (
      (host === LOCAL_EXECUTION_HOST_ID && chatId !== undefined && chats.has(chatId)) ||
      terminals.has(key(host, row.accountWslDistro, row.agent, row.sessionId))
    )
  }
}

import type {
  AiVaultListArgs,
  AiVaultListResult
} from '../../../shared/ai-vault/contracts/ai-vault-types'
import {
  requestedAiVaultSessionDepth,
  truncateAiVaultListResult
} from '../../../shared/ai-vault/scanning/ai-vault-session-depth'
import {
  aiVaultSessionInScope,
  createAiVaultScopeCwdMatcher
} from '../../../shared/ai-vault/scanning/ai-vault-scope-cwd-match'
import type { WorkerHistoryFilter } from '../../runtime/orchestration/db/worker-terminal/personal-history-worker-sessions'
import {
  projectStructuredAiVaultSessions,
  type StructuredChatOpener
} from './structured-session-ownership'

export async function listPersonalSessions(
  args: AiVaultListArgs | undefined,
  scan: (args: AiVaultListArgs) => Promise<AiVaultListResult>,
  opensChat: StructuredChatOpener,
  getWorkerFilter?: () => WorkerHistoryFilter | undefined,
  listsChatOnce = true
): Promise<AiVaultListResult> {
  let raw = await scan(args ?? {})
  const hideWorker = raw.sessions.length ? getWorkerFilter?.() : undefined
  let result = projectStructuredAiVaultSessions(raw, opensChat, listsChatOnce, hideWorker)
  const depth = requestedAiVaultSessionDepth(args)
  if (!hideWorker || depth === 'unlimited' || raw.sessions.length === result.sessions.length) {
    return result
  }
  const scope = args?.scopePaths?.length ? createAiVaultScopeCwdMatcher(args.scopePaths) : null
  const counted = (rows: AiVaultListResult) =>
    scope
      ? rows.sessions.filter((row) => !aiVaultSessionInScope(scope, row)).length
      : rows.sessions.length
  let requested = depth
  while (counted(raw) >= requested && counted(result) < depth) {
    requested *= 2
    raw = await scan({ ...args, limit: requested })
    result = projectStructuredAiVaultSessions(raw, opensChat, listsChatOnce, hideWorker)
  }
  return truncateAiVaultListResult(result, depth, args?.scopePaths)
}

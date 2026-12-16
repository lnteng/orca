import type { AiVaultSearchResponse } from '../../../shared/ai-vault/search/ai-vault-search-types'
import type { AiVaultSearchNamedSession } from '../../../shared/ai-vault/search/ai-vault-search-title-match'
import type { SessionSearchTransport } from '../../../shared/ai-vault/search/ai-vault-search-transport'
import { ensureStructuredAgentSessionHostUnlessRefused } from '../../runtime/agent-session/installation/structured-agent-session-host-refusal'
import type { WorkerHistoryFilter } from '../../runtime/orchestration/db/worker-terminal/personal-history-worker-sessions'
import { historyRowsOfChatsNamed } from './structured-chat-name-search'
import {
  finalizeUnprojectedSearchResponse,
  projectStructuredAiVaultSearchResponse,
  type StructuredChatOpener
} from './structured-session-ownership'

export async function searchWithStructuredOwners(
  search: (chatNamed: AiVaultSearchNamedSession[]) => Promise<AiVaultSearchResponse>,
  options: {
    query?: string
    ensureHost?: (() => Promise<unknown>) | undefined
    opensChat?: StructuredChatOpener
    getWorkerHistoryFilter?: () => WorkerHistoryFilter | undefined
    nextPage?: (
      cursor: string,
      chatNamed: AiVaultSearchNamedSession[]
    ) => Promise<AiVaultSearchResponse>
    transport?: SessionSearchTransport
  }
): Promise<AiVaultSearchResponse> {
  const prepareOwners = () =>
    options.ensureHost
      ? ensureStructuredAgentSessionHostUnlessRefused(options.ensureHost).then(
          () => true,
          (error: unknown) => {
            console.warn('[ai-vault-search] returning hits without native chat owners', error)
            return false
          }
        )
      : true
  const hideWorker = options.getWorkerHistoryFilter?.()
  const ready = await (options.opensChat || hideWorker ? prepareOwners() : false)
  const chatNamed =
    ready && options.opensChat && options.query ? historyRowsOfChatsNamed(options.query) : []
  const response = await search(chatNamed)
  if (response.kind !== 'results') {
    return response
  }
  const opensChat = ready ? options.opensChat : undefined
  let page = response
  const visited = new Set<string>()
  for (;;) {
    const visible = ready
      ? projectStructuredAiVaultSearchResponse(page, opensChat, options.transport, hideWorker)
      : finalizeUnprojectedSearchResponse(page, options.transport, hideWorker)
    if (
      !hideWorker ||
      visible.kind !== 'results' ||
      visible.hits.length ||
      !visible.page.hasMore ||
      !visible.page.cursor ||
      !options.nextPage ||
      visited.has(visible.page.cursor)
    ) {
      return visible
    }
    visited.add(visible.page.cursor)
    const next = await options.nextPage(visible.page.cursor, chatNamed)
    if (next.kind !== 'results') {
      return next
    }
    page = next
  }
}

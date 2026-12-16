import { open } from 'node:fs/promises'
import { extname, isAbsolute } from 'node:path'
import { FIRST_RECORD_OPEN_FLAGS, record } from './codex-rollout-jsonl-format'
import type { CodexApprovalsReviewer } from '../../../agent-launch/permissions/codex-permission-policy'

type Reviewer = CodexApprovalsReviewer | 'unconfirmed'
type Checkpoint = {
  dev: number
  ino: number
  size: number
  mtimeMs: number
  offset: number
  reviewer: Reviewer
}
const checkpoints = new Map<string, Checkpoint>()
const chunkBytes = 128 * 1024
const maxRecordBytes = 256 * 1024

function reviewerInLine(line: Buffer): Reviewer | undefined {
  if (!line.includes('"approvals_reviewer"') && !line.includes('"approval_policy"')) {
    return undefined
  }
  try {
    const entry = record(JSON.parse(line.toString('utf8')))
    const payload = record(entry?.payload)
    const settings =
      entry?.type === 'turn_context'
        ? payload
        : entry?.type === 'event_msg' && payload?.type === 'thread_settings_applied'
          ? record(payload.thread_settings)
          : undefined
    if (!settings) {
      return undefined
    }
    if (settings.approval_policy === 'never') {
      return 'unconfirmed'
    }
    if (!('approvals_reviewer' in settings)) {
      return undefined
    }
    const reviewer = settings.approvals_reviewer
    return reviewer === 'user'
      ? 'user'
      : reviewer === 'auto_review' || reviewer === 'guardian_subagent'
        ? 'auto_review'
        : 'unconfirmed'
  } catch {
    return undefined
  }
}

export async function readCodexPermissionReviewer(path: unknown): Promise<Reviewer> {
  if (typeof path !== 'string' || !isAbsolute(path) || extname(path) !== '.jsonl') {
    return 'unconfirmed'
  }
  try {
    const file = await open(path, FIRST_RECORD_OPEN_FLAGS)
    try {
      const stats = await file.stat()
      if (!stats.isFile()) {
        return 'unconfirmed'
      }
      const { dev, ino, size, mtimeMs } = stats
      const saved = checkpoints.get(path)
      const previous =
        saved?.dev === dev &&
        saved.ino === ino &&
        (size > saved.size || (size === saved.size && mtimeMs === saved.mtimeMs))
          ? saved
          : undefined
      const start = previous?.offset ?? 0
      let offset = start
      let reviewer = previous?.reviewer ?? 'unconfirmed'
      let pieces: Buffer[] = []
      let length = Number.POSITIVE_INFINITY
      let end = size
      scan: while (end > start) {
        const position = Math.max(start, end - chunkBytes)
        const chunk = Buffer.allocUnsafe(end - position)
        if ((await file.read(chunk, 0, chunk.length, position)).bytesRead !== chunk.length) {
          return 'unconfirmed'
        }
        let right = chunk.length
        while (right > 0) {
          const newline = chunk.lastIndexOf(10, right - 1)
          const startOfLine = newline + 1
          const fragment = chunk.subarray(startOfLine, right)
          length += fragment.length
          if (length <= maxRecordBytes) {
            pieces.unshift(fragment)
            if (newline !== -1 || position === start) {
              const value = reviewerInLine(
                pieces.length === 1 ? fragment : Buffer.concat(pieces, length)
              )
              if (value !== undefined) {
                reviewer = value
                break scan
              }
            }
          }
          if (newline === -1) {
            break
          }
          if (offset === start) {
            offset = position + newline + 1
          }
          pieces = []
          length = 0
          right = newline
        }
        end = position
      }
      checkpoints.delete(path)
      if (checkpoints.size >= 64) {
        checkpoints.delete(checkpoints.keys().next().value!)
      }
      checkpoints.set(path, { dev, ino, size, mtimeMs, offset, reviewer })
      return reviewer
    } finally {
      await file.close()
    }
  } catch {
    return 'unconfirmed'
  }
}

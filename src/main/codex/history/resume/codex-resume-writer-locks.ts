import { mkdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { startCodexThreadLockProbe, WRITER_LOCKS } from '../shared-store/codex-thread-writer-locks'

export async function resolveWriterLockDirs(homes: string[], create: boolean): Promise<string[]> {
  const dirs = new Map<string, string>()
  for (const home of new Set(homes)) {
    const locks = join(home, WRITER_LOCKS)
    if (create) {
      await mkdir(locks, { recursive: true })
    }
    const physical = await realpath(locks)
    dirs.set(normalizeRuntimePathForComparison(physical), physical)
  }
  return [...dirs.values()]
}

export async function probeWindowsCodexThreadWriter(
  dirs: string[],
  threadIds: string[],
  mode: 'check' | 'wait'
) {
  try {
    return (
      await startCodexThreadLockProbe(dirs, false, [], undefined, threadIds, {
        windowsWriterProbe: mode
      })
    )?.answer
  } catch {
    return undefined
  }
}

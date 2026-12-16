import { lstatSync, readdirSync, type Dirent } from 'node:fs'
import { dirname, join } from 'node:path'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'

export function isOwnedCodexResumeHome(
  home: string,
  systemHomePath: string,
  managedRootPath: string,
  managedAccountHomes: readonly string[] | undefined
): boolean {
  const homeKey = normalizeRuntimePathForComparison(home)
  return (
    homeKey === normalizeRuntimePathForComparison(systemHomePath) ||
    homeKey === normalizeRuntimePathForComparison(managedRootPath) ||
    Boolean(
      managedAccountHomes?.some((managed) => normalizeRuntimePathForComparison(managed) === homeKey)
    )
  )
}

export function discoverLocalCodexSessionHomes(systemHome: string): string[] {
  const parent = dirname(systemHome)
  let entries: Dirent[]
  try {
    entries = readdirSync(parent, { withFileTypes: true })
  } catch {
    return []
  }

  return entries.flatMap((entry) => {
    if (!entry.isDirectory() || !entry.name.startsWith('.codex-')) {
      return []
    }
    const home = join(parent, entry.name)
    try {
      return lstatSync(join(home, 'sessions'), { throwIfNoEntry: false })?.isDirectory()
        ? [home]
        : []
    } catch {
      return []
    }
  })
}

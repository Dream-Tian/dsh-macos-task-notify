import { lstat, readdir, rename, readFile, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const navigationDirectory = () => join(homedir(), '.dsh', 'macos-task-notify', 'navigation')
const MAX_AGE = 10 * 60 * 1000
const isSessionId = value => typeof value === 'string' && /^[a-zA-Z0-9._:-]{1,300}$/.test(value)

/** Consume one clicked notification target. Files contain only a local ID and timestamp. */
export async function consumeNavigation({ directory = navigationDirectory(), now = Date.now } = {}) {
  try {
    const stat = await lstat(directory)
    if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) return null
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  let entries
  try { entries = await readdir(directory, { withFileTypes: true }) } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  // Click files are ordered by generated timestamp; stale/invalid entries are ignored.
  const candidates = entries.filter(x => x.isFile() && /^\d{13}-[a-f0-9-]{36}\.json$/i.test(x.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  for (const item of candidates) {
    const file = join(directory, item.name)
    const claim = file + '.claimed'
    try { await rename(file, claim) } catch (error) {
      if (error?.code === 'ENOENT') continue
      throw error
    }
    try {
      const stat = await lstat(claim)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 2048) continue
      const data = JSON.parse(await readFile(claim, 'utf8'))
      const age = now() - data.clickedAt
      if (!isSessionId(data.sessionId) || !Number.isFinite(age) || age < -60000 || age > MAX_AGE) continue
      return data.sessionId
    } catch {
      // A malformed click must not break other notifications.
    } finally {
      await unlink(claim).catch(() => {})
    }
  }
  return null
}

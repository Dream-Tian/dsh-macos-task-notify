import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
const exec = promisify(execFile)
const app = fileURLToPath(new URL('./DeepSeek Harness Notify.app', import.meta.url))
const authorize = process.argv.includes('--authorize')
const dir = await mkdtemp(join(tmpdir(), 'dsh-notice-permission-'))
const result = join(dir, 'result.json')
try {
  await exec('/usr/bin/open', [
    ...(authorize ? [] : ['-g', '-j']), '-n', '-W', '-a', app,
    '--args', authorize ? '--authorize' : '--status', result,
  ], { timeout: 135_000 })
  const response = JSON.parse(await readFile(result, 'utf8'))
  if (!response.ok) throw new Error(response.error)
  console.log('通知权限：' + response.status)
  if (response.status === 'denied') console.log('请打开系统设置 → 通知，允许 DeepSeek Harness 通知。')
  if (response.status === 'not-determined') console.log('运行 node native/permission.mjs --authorize 申请通知权限。')
} finally {
  await rm(dir, { recursive: true, force: true })
}

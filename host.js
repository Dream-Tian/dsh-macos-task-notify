import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

// A link: plugin lives outside the profile's node_modules. Resolve DSH's own
// installed schema package when the normal runtime resolver cannot reach it.
let z
try { ({ default: z } = await import('@deepseek-ai/schemastery')) }
catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error
  const profile = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'profiles', 'desktop', 'package.json')
  const manifest = createRequire(profile).resolve('@deepseek-ai/schemastery/package.json')
  ;({ default: z } = await import(pathToFileURL(join(dirname(manifest), 'lib/index.mjs')).href))
}
import { apply as applyNotifier, normalizeConfig, sendMacNotification } from './index.js'
import { consumeNavigation } from './navigation.js'

export const name = 'macos-task-notify'
export const inject = ['connection']
const bool = (description, value = true) => z.boolean().description(description).default(value).volatile()
export const Config = z.object({
  enabled: bool('启用 macOS 任务通知'),
  sound: bool('播放通知提示音'),
  soundName: z.string().description('提示音名称（例如 Glass、Ping、Pop）').default('Glass').volatile(),
  responsePreview: bool('在任务完成通知中显示回复摘要'),
  privacyMode: bool('隐私模式：隐藏会话名称和所有正文详情', false),
  preciseJump: bool('点击通知精确打开对应会话'),
  foregroundPolicy: z.union(['always', 'important-only', 'background-only'])
    .description('前台通知：全部提醒 / 仅提醒重要事件 / 仅后台提醒')
    .default('important-only').volatile(),
  notify: z.object({
    completion: z.boolean().description('任务完成').default(true),
    error: z.boolean().description('任务出错').default(true),
    blocked: z.boolean().description('任务被阻塞').default(true),
    goal: z.boolean().description('目标完成').default(true),
    userAction: z.boolean().description('需要你操作').default(true),
  }).default({}).volatile(),
})

const response = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
})

export function apply(ctx, config = {}) {
  applyNotifier(ctx, config)
  // Exact routes are owner-authenticated by DSH Connection; only the desktop
  // client requests pending click targets. The route exposes no message text.
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/macos-task-notify/navigation',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      if (request.headers.get('x-dsh-notify-client') !== 'desktop') return response({ error: 'desktop only' }, 403)
      try {
        const target = await consumeNavigation()
        return response({ target })
      } catch (error) {
        ctx.logger?.warn?.('[macos-task-notify] 会话跳转失败：' + String(error?.message || error))
        return response({ error: 'navigation failed' }, 500)
      }
    },
  }), 'macos-task-notify: navigation inbox')
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/macos-task-notify/test',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      if (request.headers.get('x-dsh-notify-client') !== 'desktop') return response({ error: 'desktop only' }, 403)
      const options = normalizeConfig(config)
      try {
        await sendMacNotification('测试通知', 'macOS 任务通知工作正常。', {
          sound: options.sound,
          soundName: options.soundName,
          foregroundPolicy: 'always',
          kind: 'test',
        })
        return response({ ok: true })
      } catch (error) {
        return response({ ok: false, error: String(error?.message || error).slice(0, 300) }, 500)
      }
    },
  }), 'macos-task-notify: settings test notification')
}

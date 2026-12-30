import { execFile } from 'node:child_process'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const name = 'macos-task-notify'
export const inject = []

const MAX_TITLE = 80
const MAX_BODY = 180
const DEDUPE_MS = 2000
const DEFAULT_SOUND = 'Glass'

/**
 * Normalize the plugin row config without requiring an external schema package.
 */
const unwrap = value => value && typeof value.get === 'function' ? value.get() : value
export function normalizeConfig(config = {}) {
  const source = Object.fromEntries(Object.entries(unwrap(config) || {}).map(([key, value]) => [key, unwrap(value)]))
  const notify = source.notify && typeof source.notify === 'object' ? source.notify : {}
  return {
    enabled: source.enabled !== false,
    sound: source.sound !== false,
    soundName: cleanText(source.soundName, 40) || DEFAULT_SOUND,
    responsePreview: source.responsePreview !== false,
    privacyMode: source.privacyMode === true,
    preciseJump: source.preciseJump !== false,
    foregroundPolicy: ['always', 'important-only', 'background-only'].includes(source.foregroundPolicy) ? source.foregroundPolicy : 'important-only',
    notify: {
      completion: notify.completion !== false,
      error: notify.error !== false,
      blocked: notify.blocked !== false,
      goal: notify.goal !== false,
      userAction: notify.userAction !== false,
    },
  }
}

export function cleanText(value, max = MAX_BODY) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  const chars = Array.from(text)
  if (chars.length <= max) return text
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`
}

const PRIVATE_BODY = {
  completion: '任务已完成，点击查看结果。',
  error: '任务出现错误，点击查看详情。',
  blocked: '任务暂时无法继续，点击查看详情。',
  'goal-complete': '目标已达成，点击查看详情。',
  'user-action': '等待你的确认或回答，点击继续。',
}
const DEFAULT_COMPLETION_BODY = '本轮任务已完成，点击通知查看结果。'

/** Privacy affects every content field; sessionId is internal click metadata only. */
export function formatNotice(payload, options = normalizeConfig({})) {
  const hidden = options.privacyMode === true
  return {
    kind: payload.kind,
    title: cleanText(payload.title, MAX_TITLE),
    subtitle: hidden ? '' : cleanText(payload.subtitle, 64),
    body: hidden ? PRIVATE_BODY[payload.kind] || '点击查看详情。'
      : payload.kind === 'completion' && options.responsePreview === false ? DEFAULT_COMPLETION_BODY
      : cleanText(payload.body, MAX_BODY),
    sessionId: options.preciseJump !== false && typeof payload.sessionId === 'string' ? payload.sessionId : '',
  }
}

export async function sendMacNotification(title, body, options = {}) {
  if (process.platform !== 'darwin') throw new Error('macOS only')
  const helper = fileURLToPath(new URL('./native/DeepSeek Harness Notify.app', import.meta.url))
  try {
    await access(join(helper, 'Contents', 'MacOS', 'notify'))
  } catch {
    throw new Error('本地通知助手未构建，请在插件目录运行 node native/build.mjs')
  }
  const dir = await mkdtemp(join(tmpdir(), 'dsh-notice-'))
  const request = join(dir, 'request.json')
  const result = join(dir, 'result.json')
  try {
    await writeFile(request, JSON.stringify({
      title: cleanText(title, MAX_TITLE),
      subtitle: cleanText(options.subtitle, 64),
      body: cleanText(body),
      sound: options.sound !== false,
      soundName: cleanText(options.soundName, 40) || DEFAULT_SOUND,
      kind: String(options.kind || 'test'),
      sessionId: typeof options.sessionId === 'string' ? options.sessionId : '',
      foregroundPolicy: ['always','important-only','background-only'].includes(options.foregroundPolicy) ? options.foregroundPolicy : 'always',
    }), { mode: 0o600 })
    // Launch the local notification app; never change the installed DSH app.
    await execFileAsync('/usr/bin/open', [
      '-g', '-j', '-n', '-W', '-a', helper, '--args', '--send', request, result,
    ], { timeout: 135_000 })
    const response = JSON.parse(await readFile(result, 'utf8'))
    if (response.ok !== true) throw new Error(response.error || '发送通知失败')
    return response.status || 'sent'
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function toFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function isRootAgent(agent) {
  try {
    const header = agent?.session?.header
    const headerDepth = toFiniteNumber(header?.delegationDepth)
    const runtimeDepth = toFiniteNumber(agent?.options?.subagentDepth)
    const depth = Math.max(headerDepth ?? 0, runtimeDepth ?? 0)
    if (depth > 0) return false
    if (header?.parentSession != null) return false
    if (header?.origin === 'subagent') return false
    return true
  } catch {
    return true
  }
}

export function isRootSession(session) {
  try {
    const header = session?.header
    const depth = toFiniteNumber(header?.delegationDepth)
    if ((depth ?? 0) > 0) return false
    if (header?.parentSession != null) return false
    if (header?.origin === 'subagent') return false
    return true
  } catch {
    return true
  }
}

export function sessionTitle(session, sessionId = '') {
  const meaningful = (value) => {
    if (typeof value !== 'string') return ''
    const title = cleanText(value, 64)
    const id = String(sessionId || session?.id || '')
    const bare = title.replace(/^(?:会话|session)\s+/i, '')
    if (!title || (id && (bare === id || bare === id.slice(0, 8)))) return ''
    // Suppress opaque autogenerated placeholders, including "会话 session-".
    if (/^(?:会话\s*)?session[-_][a-z0-9_-]*$/i.test(title)) return ''
    return title
  }
  try {
    const direct = meaningful(session?.title)
    if (direct) return direct
    const events = session?.events
    if (Array.isArray(events)) {
      for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index]
        if (event?.type !== 'session/title') continue
        const title = meaningful(event?.data?.title)
        if (title) return title
      }
    }
  } catch {
    // A missing title should not expose an internal session ID.
  }
  return ''
}

export function summarizeError(error) {
  if (error == null) return ''
  if (typeof error === 'string') return cleanText(error, 120)
  if (typeof error === 'object') {
    for (const key of ['message', 'detail', 'description']) {
      if (typeof error[key] === 'string' && error[key].trim() !== '') {
        return cleanText(error[key], 120)
      }
    }
    try {
      const json = JSON.stringify(error)
      if (json && json !== '{}') return cleanText(json, 120)
    } catch {
      // Use the generic conversion below.
    }
  }
  return cleanText(String(error), 120)
}

function agentId(agent) {
  // Session events and agent events must share the same dedupe key.
  const raw = agent?.session?.id ?? agent?.id
  return raw == null ? '' : String(raw)
}

// Never show provider reasoning, tool arguments, tool results or older answers.
function assistantPreview(event) {
  if (event?.type !== 'assistant/message' || event.data?.interrupted) return ''
  const content = event.data?.message?.content
  if (!Array.isArray(content) || content.some((block) => block?.type === 'tool-call')) return ''
  return cleanText(content.filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join(' ')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\*\*|__|```/g, ''), MAX_BODY)
}

function recentTurn(session) {
  const events = session?.events
  if (!Array.isArray(events)) return null
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]
    if (event?.type === 'turn/start' || event?.type === 'turn/end') {
      return toFiniteNumber(event.data?.turn)
    }
  }
  return null
}

export function createTaskNotifier({
  send,
  now = Date.now,
  options = normalizeConfig({}),
  getOptions = () => options,
  logger,
} = {}) {
  if (typeof send !== 'function') throw new TypeError('createTaskNotifier requires a send function')

  const states = new Map()
  const stateFor = (id) => {
    let state = states.get(id)
    if (state) return state
    state = {
      id,
      turn: null,
      lastOutcome: null,
      suppressCompletion: false,
      preview: '',
      notified: new Map(),
      fallbackAt: new Map(),
      pauseIds: new Set(),
    }
    states.set(id, state)
    return state
  }

  const advanceTurn = (state, rawTurn) => {
    const turn = toFiniteNumber(rawTurn)
    if (turn == null) return true
    if (state.turn != null && turn < state.turn) return false
    if (turn !== state.turn) {
      // Goal events can arrive before the first turn/start. Preserve their
      // suppression and migrate unkeyed notices when assigning an initial turn.
      if (state.turn == null) {
        for (const kind of state.fallbackAt.keys()) state.notified.set(String(turn) + ':' + kind, true)
        state.fallbackAt.clear()
      } else {
        state.lastOutcome = null
        state.suppressCompletion = false
        state.preview = ''
      }
      state.turn = turn
      for (const key of state.notified.keys()) {
        const old = Number(key.split(':', 1)[0])
        if (old < turn - 32) state.notified.delete(key)
      }
    }
    return true
  }

  const allowed = (kind) => {
    const options = getOptions()
    const gate = {
      completion: 'completion',
      error: 'error',
      blocked: 'blocked',
      'goal-complete': 'goal',
      'user-action': 'userAction',
    }[kind]
    return gate !== undefined && options.enabled !== false && options.notify[gate] !== false
  }

  const emit = (kind, title, subtitle, body, sessionId) => {
    if (!allowed(kind)) return false
    try {
      const result = send(formatNotice({ kind, title, subtitle, body, sessionId }, getOptions()))
      if (result && typeof result.catch === 'function') {
        result.catch((error) => {
          logger?.warn?.('[macos-task-notify] 发送失败：' + summarizeError(error))
        })
      }
      return true
    } catch (error) {
      logger?.warn?.('[macos-task-notify] 发送失败：' + summarizeError(error))
      return false
    }
  }

  const emitOnce = (state, turn, kind, title, subtitle, body) => {
    if (!allowed(kind)) return false
    if (turn != null) {
      const key = String(turn) + ':' + kind
      if (state.notified.has(key)) return true
      if (!emit(kind, title, subtitle, body, state.id)) return false
      state.notified.set(key, true)
      return true
    }
    // Only use the old time window when a legacy event has no turn at all.
    const timestamp = now()
    if (timestamp - (state.fallbackAt.get(kind) ?? -Infinity) < DEDUPE_MS) return true
    if (!emit(kind, title, subtitle, body, state.id)) return false
    state.fallbackAt.set(kind, timestamp)
    return true
  }

  const notifyError = (session, id, error, state, turn) => {
    const detail = summarizeError(error)
    emitOnce(state, turn, 'error', '任务出错', sessionTitle(session, id),
      detail || '任务未能完成，点击通知查看详情。')
  }

  const notifyBlocked = (session, id, state, turn, detail) =>
    emitOnce(state, turn, 'blocked', '任务被阻塞', sessionTitle(session, id),
      cleanText(detail) || '任务暂时无法继续，点击通知查看详情。')

  return {
    onAgentStatus(payload) {
      const agent = payload?.agent
      if (payload?.status !== 'idle' || !isRootAgent(agent)) return
      const id = agentId(agent)
      if (id === '') return
      const state = stateFor(id)
      if (state.lastOutcome === 'completed' && !state.suppressCompletion) {
        emitOnce(state, state.turn, 'completion', '任务已完成', sessionTitle(agent.session, id),
          (getOptions().responsePreview !== false && state.preview) || DEFAULT_COMPLETION_BODY)
      }
      state.lastOutcome = null
      state.suppressCompletion = false
      state.preview = ''
      state.pauseIds.clear()
    },

    onAgentError(payload) {
      const agent = payload?.agent
      if (!isRootAgent(agent)) return
      const id = agentId(agent)
      if (id === '') return
      const state = stateFor(id)
      const turn = toFiniteNumber(payload?.turn) ?? state.turn ?? recentTurn(agent.session)
      if (advanceTurn(state, turn)) state.lastOutcome = 'error'
      notifyError(agent.session, id, payload?.error, state, turn)
    },

    onSessionEvent(session, event) {
      const type = event?.type
      if (!['turn/start', 'assistant/message', 'turn/end'].includes(type) || !isRootSession(session)) return
      const id = session?.id == null ? '' : String(session.id)
      if (id === '') return
      const state = stateFor(id)
      const turn = toFiniteNumber(event?.data?.turn) ?? state.turn
      if (!advanceTurn(state, turn)) return
      if (type === 'turn/start') return
      if (type === 'assistant/message') {
        state.preview = assistantPreview(event)
        return
      }

      const reason = event?.data?.reason
      const kind = reason?.kind
      switch (kind) {
        case 'completed':
          if (!state.suppressCompletion) state.lastOutcome = 'completed'
          break
        case 'error':
          state.lastOutcome = 'error'
          notifyError(session, id, reason?.error, state, turn)
          break
        case 'blocked':
          state.lastOutcome = 'blocked'
          notifyBlocked(session, id, state, turn,
            typeof reason?.message === 'string' ? reason.message : '')
          break
        default:
          state.lastOutcome = typeof kind === 'string' && kind !== '' ? kind : 'other'
          break
      }
    },

    onGoalChanged(payload) {
      const agent = payload?.agent
      if (!isRootAgent(agent)) return
      const id = agentId(agent)
      if (id === '') return
      const state = stateFor(id)
      const turn = toFiniteNumber(payload?.turn) ?? state.turn ?? recentTurn(agent.session)
      if (!advanceTurn(state, turn)) return
      const change = payload?.change
      if (change?.operation === 'complete') {
        const objective = typeof change?.goal?.objective === 'string' ? cleanText(change.goal.objective, MAX_BODY) : ''
        // A disabled goal notification must not swallow ordinary completion.
        if (emitOnce(state, turn, 'goal-complete', '目标已完成', sessionTitle(agent.session, id),
          objective || '目标已达成，点击通知查看详情。')) {
          state.lastOutcome = 'goal-complete'
          state.suppressCompletion = true
        }
        return
      }
      if (change?.operation === 'block') {
        state.lastOutcome = 'blocked'
        state.suppressCompletion = true
        notifyBlocked(agent.session, id, state, turn, change?.goal?.objective)
      }
    },

    onAgentPaused(payload) {
      const agent = payload?.agent
      if (!isRootAgent(agent)) return
      const id = agentId(agent)
      if (id === '') return
      const state = stateFor(id)
      const pauseId = payload?.id == null ? '' : String(payload.id)
      if (pauseId !== '' && state.pauseIds.has(pauseId)) return
      if (pauseId !== '') state.pauseIds.add(pauseId)
      emit('user-action', '需要你操作', sessionTitle(agent.session, id), '等待你的确认或回答，点击通知继续。', id)
    },

    onAgentResumed(payload) {
      const id = agentId(payload?.agent)
      if (id === '') return
      const state = states.get(id)
      if (!state) return
      const pauseId = payload?.id == null ? '' : String(payload.id)
      if (pauseId !== '') state.pauseIds.delete(pauseId)
    },

    onAgentDisposed(payload) {
      const id = agentId(payload?.agent)
      if (id !== '') states.delete(id)
    },
  }
}

function makeLogger(ctx) {
  const write = (method, fallback) => (message) => {
    try {
      const fn = ctx?.logger?.[method]
      if (typeof fn === 'function') {
        fn.call(ctx.logger, message)
        return
      }
    } catch {
      // Use the fallback below.
    }
    if (fallback) fallback(message)
  }
  return {
    info: write('info', null),
    warn: write('warn', (message) => console.warn(message)),
  }
}

export function apply(ctx, config = {}) {
  const getOptions = () => normalizeConfig(config)

  const logger = makeLogger(ctx)
  let queue = Promise.resolve()

  const send = (payload) => {
    queue = queue.then(async () => {
      try {
        const options = getOptions()
        if (!options.enabled) return
        const notice = formatNotice(payload, options)
        const status = await sendMacNotification(notice.title, notice.body, {
          subtitle: notice.subtitle,
          sound: options.sound,
          soundName: options.soundName,
          sessionId: notice.sessionId,
          kind: notice.kind,
          foregroundPolicy: options.foregroundPolicy,
        })
        if (status === 'suppressed') return
        logger.info(`[macos-task-notify] ${payload.kind}: ${payload.title}`)
      } catch (error) {
        logger.warn(`[macos-task-notify] 发送失败：${summarizeError(error)}`)
      }
    })
  }

  const notifier = createTaskNotifier({ send, getOptions, logger })
  const guard = (handler) => (...args) => {
    try {
      handler(...args)
    } catch (error) {
      logger.warn(`[macos-task-notify] 事件处理失败：${summarizeError(error)}`)
    }
  }

  ctx.on('agent/status', guard((payload) => notifier.onAgentStatus(payload)))
  ctx.on('agent/error', guard((payload) => notifier.onAgentError(payload)))
  ctx.on('session/event', guard((session, event) => notifier.onSessionEvent(session, event)))
  ctx.on('goal/changed', guard((payload) => notifier.onGoalChanged(payload)))
  ctx.on('agent/paused', guard((payload) => notifier.onAgentPaused(payload)))
  ctx.on('agent/resumed', guard((payload) => notifier.onAgentResumed(payload)))
  ctx.on('agent/disposed', guard((payload) => notifier.onAgentDisposed(payload)))
}

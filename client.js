window.__ModuleLoader__.load({
  id: '@local/dsh-macos-task-notify',
  factory(require) {
    const React = require('react')
    const { Switch, Menu, Button, IconChevronDownOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives/client')
    const h = React.createElement
    const NS = 'macosTaskNotify'
    const namespace = 'macos-task-notify'
    const zh = {
      nav: '任务通知', intro: '在 macOS 通知中心接收 DeepSeek Harness 的任务提醒。',
      loading: '正在读取通知设置…', unavailable: '当前通知设置不可用。',
      failure: '设置保存失败，请重试。', readOnly: '当前配置为只读。',
      enabled: '启用任务通知', enabledDesc: '通过系统通知中心接收提醒。',
      sound: '提示音', soundDesc: '播放 macOS 系统通知声音。',
      soundName: '提示音名称', preview: '回复摘要', previewDesc: '任务完成时显示最后一段公开回复。',
      private: '隐私模式', privateDesc: '隐藏会话名称、回复、错误和目标详情，仅显示任务状态。',
      jump: '精确跳转', jumpDesc: '点击通知时打开对应 DSH 会话。',
      smart: '前台通知', smartDesc: '当 DeepSeek Harness 在前台时，选择哪些通知仍需发送。',
      always: '全部提醒', important: '仅重要事件（推荐）', background: '仅后台提醒',
      preferences: '通知偏好', audio: '提示音设置', testingGroup: '通知测试', testDesc: '发送一条本地测试通知，检查系统通知是否正常。',
      types: '通知类型', completion: '任务完成', error: '任务出错', blocked: '任务被阻塞', goal: '目标完成', userAction: '需要你操作',
      test: '发送测试通知', testing: '正在发送…', testOk: '测试通知已发送。', testFail: '通知发送失败：',
    }
    const en = {
      nav: 'Task notifications', intro: 'Receive local DeepSeek Harness alerts in macOS Notification Center.',
      loading: 'Loading notification settings…', unavailable: 'Notification settings are not available.',
      failure: 'Could not save setting. Try again.', readOnly: 'These settings are read-only.',
      enabled: 'Enable task notifications', enabledDesc: 'Receive alerts from Notification Center.',
      sound: 'Play sound', soundDesc: 'Play the selected macOS system notification sound.',
      soundName: 'Sound', preview: 'Reply preview', previewDesc: 'Preview the last visible reply when a task finishes.',
      private: 'Privacy mode', privateDesc: 'Hide session names, reply previews, errors and goal details.',
      jump: 'Open exact session', jumpDesc: 'Click a notification to open the corresponding session.',
      smart: 'Foreground notifications', smartDesc: 'Choose which alerts appear when DeepSeek Harness is in front.',
      always: 'All alerts', important: 'Important only (recommended)', background: 'Background only',
      preferences: 'Notification preferences', audio: 'Sound settings', testingGroup: 'Test delivery', testDesc: 'Send a local notification to check system delivery.',
      types: 'Notification types', completion: 'Task completed', error: 'Task error', blocked: 'Task blocked', goal: 'Goal completed', userAction: 'Action required',
      test: 'Send test notification', testing: 'Sending…', testOk: 'Test notification sent.', testFail: 'Delivery failed: ',
    }
    const isDesktop = () => window.location.protocol === 'dsh-app:' &&
      window.location.hostname === 'app' && window.dshDesktop != null
    const post = async path => {
      const response = await fetch('api/macos-task-notify/' + path, {
        method: 'POST', headers: { 'x-dsh-notify-client': 'desktop' }, cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'HTTP ' + response.status)
      return data
    }
    // Use the same theme tokens and primitives as DSH's General Settings.
    // No browser-native checkbox or select UI is rendered here.
    const sectionStyle = { display: 'flex', flexDirection: 'column', gap: 28, width: '100%', minWidth: 0, padding: '8px 0', color: 'var(--dsw-alias-label-primary)' }
    const headingStyle = { margin: '0 0 -4px', fontSize: 18, lineHeight: '28px', fontWeight: 500 }
    const groupStyle = { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }
    const groupTitleStyle = { margin: 0, fontSize: 13, lineHeight: '22px', fontWeight: 500, color: 'var(--dsw-alias-label-primary)' }
    const cardStyle = { minWidth: 0, padding: '0 16px', border: '0.5px solid var(--dsw-alias-settings-card-stroke)', borderRadius: 'var(--dsw-radius-xl)', background: 'var(--dsw-alias-settings-card-fill)' }
    const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, padding: '16px 0', minWidth: 0 }
    const rowTextStyle = { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }
    const labelStyle = { fontSize: 14, fontWeight: 400, lineHeight: '22px', color: 'var(--dsw-alias-label-primary)' }
    const descriptionStyle = { fontSize: 12, fontWeight: 400, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' }
    const selectorStyle = {
      display: 'inline-flex', alignItems: 'center', gap: 12, height: 36, padding: '0 14px', border: 'none',
      borderRadius: 'var(--dsw-radius-md)', background: 'var(--dsw-alias-bg-module-platform)',
      font: 'inherit', fontSize: 14, lineHeight: '22px', color: 'var(--dsw-alias-label-primary)', whiteSpace: 'nowrap', cursor: 'pointer',
    }
    const options = ['Glass','Basso','Blow','Bottle','Frog','Funk','Hero','Morse','Ping','Pop','Purr','Sosumi','Submarine','Tink']

    function Selector({ label, selected, choices, disabled, onSelect }) {
      const [open, setOpen] = React.useState(false)
      const ref = React.useRef(null)
      const close = React.useCallback(() => setOpen(false), [])
      React.useEffect(() => { if (disabled) close() }, [disabled, close])
      const items = choices.map(([id,label]) => ({ id, label }))
      const selectedLabel = items.find(item => item.id === selected)?.label ?? selected
      const anchor = h('button', {
        ref, type: 'button', disabled,
        'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': open,
        style: { ...selectorStyle, ...(disabled ? { opacity: .5, cursor: 'default' } : {}) },
        onClick: () => setOpen(value => !value),
        onPointerEnter: event => { if (!disabled) event.currentTarget.style.background = 'var(--dsw-alias-interactive-bg-hover)' },
        onPointerLeave: event => { event.currentTarget.style.background = 'var(--dsw-alias-bg-module-platform)' },
      }, selectedLabel, h(IconChevronDownOutlineRegular, { style: { flex: 'none' } }))
      return h(Menu, {
        open, onClose: close, items, selectedId: selected,
        onSelect: id => { ref.current?.focus({ preventScroll: true }); close(); if (id !== selected) onSelect(id) },
        align: 'end', portal: true, selection: 'check', minWidthFromAnchor: true,
        maxVisibleRows: 9, anchor,
      })
    }

    function SettingsCard({ title, rows }) {
      const headingId = React.useId()
      return h('section', { style: groupStyle, 'aria-labelledby': headingId },
        h('h3', { id: headingId, style: groupTitleStyle }, title),
        h('div', { style: cardStyle }, rows.map((item, index) => h('div', {
          key: item.key ?? index,
          style: index === 0 ? undefined : { borderTop: '0.5px solid var(--dsw-alias-border-l2)' },
        }, item))))
    }

    function Panel({ form, t }) {
      const snapshot = React.useSyncExternalStore(
        React.useCallback(listener => form.subscribe(listener), [form]),
        React.useCallback(() => form.getSnapshot(), [form]),
      )
      const [error, setError] = React.useState('')
      const [pending, setPending] = React.useState(() => new Set())
      const [testing, setTesting] = React.useState(false)
      const [testMessage, setTestMessage] = React.useState('')
      const write = async (path, value) => {
        const key = path.join('.')
        setError('')
        setPending(previous => new Set(previous).add(key))
        try {
          if (!await form.mutate([{ op: 'set', path, value }])) setError(t('failure'))
        } catch { setError(t('failure')) }
        finally {
          setPending(previous => { const next = new Set(previous); next.delete(key); return next })
        }
      }
      if (snapshot.status !== 'ready') return h('p', { role: 'status', style: descriptionStyle }, t(snapshot.status === 'loading' ? 'loading' : 'unavailable'))
      const value = snapshot.value || {}
      const writable = snapshot.writable
      const unavailable = (path, disabled) => !writable || disabled || pending.has(path.join('.'))
      const row = (key, desc, control) => h('div', { key, style: rowStyle, role: 'group', 'aria-label': t(key) },
        h('div', { style: rowTextStyle },
          h('div', { style: labelStyle }, t(key)),
          desc && h('div', { style: descriptionStyle }, t(desc))), control)
      const toggle = (key, desc, checked, path, disabled = false) => row(key, desc, h(Switch, {
        checked, label: t(key), disabled: unavailable(path, disabled),
        onChange: next => void write(path, next),
      }))
      const select = (key, desc, selected, choices, path, disabled = false) => row(key, desc, h(Selector, {
        label: t(key), selected, choices, disabled: unavailable(path, disabled),
        onSelect: next => void write(path, next),
      }))
      const test = async () => {
        setTesting(true); setTestMessage('')
        try { await post('test'); setTestMessage(t('testOk')) }
        catch (error) { setTestMessage(t('testFail') + String(error?.message || error)) }
        finally { setTesting(false) }
      }
      return h('section', { style: sectionStyle },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h('h2', { style: headingStyle }, t('nav')),
          h('p', { style: { ...descriptionStyle, margin: 0 } }, t('intro'))),
        !writable && h('p', { role: 'status', style: descriptionStyle }, t('readOnly')),
        error && h('p', { role: 'alert', style: { ...descriptionStyle, margin: 0, color: 'var(--dsw-alias-label-error, #b3261e)' } }, error),
        h(SettingsCard, { title: t('preferences'), rows: [
          toggle('enabled', 'enabledDesc', value.enabled !== false, ['enabled']),
          select('smart', 'smartDesc', value.foregroundPolicy || 'important-only', [['always',t('always')],['important-only',t('important')],['background-only',t('background')]], ['foregroundPolicy'], value.enabled === false),
          toggle('jump', 'jumpDesc', value.preciseJump !== false, ['preciseJump'], value.enabled === false),
          toggle('private', 'privateDesc', value.privacyMode === true, ['privacyMode'], value.enabled === false),
          toggle('preview','previewDesc', value.responsePreview !== false, ['responsePreview'], value.enabled === false || value.privacyMode === true),
        ] }),
        h(SettingsCard, { title: t('audio'), rows: [
          toggle('sound','soundDesc',value.sound !== false,['sound'],value.enabled === false),
          select('soundName', null, options.includes(value.soundName) ? value.soundName : 'Glass', options.map(s => [s,s]), ['soundName'], value.enabled === false || value.sound === false),
        ] }),
        h(SettingsCard, { title: t('types'), rows: ['completion','error','blocked','goal','userAction'].map(key =>
          toggle(key, null, value.notify?.[key] !== false, ['notify',key], value.enabled === false)) }),
        isDesktop() && h(SettingsCard, { title: t('testingGroup'), rows: [
          h('div', { key: 'test', style: rowStyle },
            h('div', { style: rowTextStyle },
              h('div', { style: labelStyle }, t('test')),
              h('div', { style: descriptionStyle, role: testMessage ? 'status' : undefined }, testMessage || t('testDesc'))),
            h(Button, { variant: 'outline', disabled: testing, onClick: () => void test() }, t(testing ? 'testing' : 'test'))),
        ] }))
    }

    return {
      inject: ['slots', 'locale', 'configForms', 'uiWorkspace'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'macos-notify: locales')
        const form = ctx.configForms.get(namespace)
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'macos-task-notify', order: 60, label: () => t('nav'), locale: NS,
        }, () => h(Panel, { form, t }))), 'macos-notify: settings section')
        if (!isDesktop()) return
        ctx.effect(() => {
          let stopped = false, inFlight = false, pending = null
          async function poll() {
            if (stopped || inFlight || document.visibilityState !== 'visible' || !document.hasFocus()) return
            inFlight = true
            try {
              if (!pending) pending = (await post('navigation')).target
              if (pending && !stopped) {
                await ctx.uiWorkspace.openSession(pending)
                pending = null
              }
            } catch (error) {
              // A disconnected Host during start-up is normal. Retry once online.
              // If the requested session no longer exists, avoid a permanent retry loop.
              if (pending && !stopped) { console.warn('[macos-task-notify] navigation:', error); pending = null }
            } finally { inFlight = false }
          }
          const timer = window.setInterval(() => void poll(), 1800)
          window.addEventListener('focus', poll)
          document.addEventListener('visibilitychange', poll)
          void poll()
          return () => {
            stopped = true
            window.clearInterval(timer)
            window.removeEventListener('focus', poll)
            document.removeEventListener('visibilitychange', poll)
          }
        }, 'macos-notify: notification navigation')
      },
    }
  },
})

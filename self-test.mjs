import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import {consumeNavigation} from './navigation.js'
import { createTaskNotifier, normalizeConfig, cleanText, sendMacNotification } from './index.js'

const rootAgent = (id, title = '演示任务') => ({
  id: 'runtime-' + id,
  session: { id, header: {}, events: [{ type: 'session/title', data: { title } }] },
})
function harness(config = {}) {
  const sent = []
  let clock = 1000
  const notifier = createTaskNotifier({ send: payload => sent.push(payload), now: () => clock, options: normalizeConfig(config) })
  const agent = rootAgent('demo', '部署任务')
  return {
    sent, notifier, agent,
    start(turn) { notifier.onSessionEvent(agent.session, { type: 'turn/start', data: { turn } }) },
    end(turn, kind, extra = {}) { notifier.onSessionEvent(agent.session, { type: 'turn/end', data: { turn, reason: { kind, ...extra } } }) },
    idle() { notifier.onAgentStatus({ agent, status: 'idle' }) },
    advance(ms) { clock += ms },
    error(turn, message = '网络错误') { notifier.onAgentError({ agent, turn, error: { message } }) },
    goal(operation, objective = '完成部署') { notifier.onGoalChanged({ agent, change: { operation, goal: { objective } } }) },
    answer(turn, content, extra = {}) { notifier.onSessionEvent(agent.session, { type: 'assistant/message', data: { turn, message: { content }, ...extra } }) },
  }
}
const kinds = h => h.sent.map(x => x.kind)
const text = value => ({ type: 'text', text: value })

// 1. Completion requires idle; display the actual final visible text only.
{
  const h = harness()
  h.start(1)
  h.answer(1, [{ type: 'reasoning', text: '不应出现在通知中' }, text('**部署完成**，服务已启动。')])
  h.end(1, 'completed')
  assert.equal(h.sent.length, 0)
  h.idle()
  h.idle()
  assert.deepEqual(h.sent, [{ kind: 'completion', title: '任务已完成', subtitle: '部署任务', body: '部署完成，服务已启动。', sessionId: 'demo' }])
}
// 2. Error events for the very same turn are deduped even after 3 seconds.
{
  const h = harness()
  h.start(1)
  h.error(1)
  h.advance(3000)
  h.end(1, 'error', { error: { message: '网络错误' } })
  h.idle()
  assert.deepEqual(h.sent, [{ kind: 'error', title: '任务出错', subtitle: '部署任务', body: '网络错误', sessionId: 'demo' }])
}
// 3. Two distinct turns within the original 2-second window each notify.
{
  const h = harness()
  h.start(1); h.end(1, 'error'); h.idle()
  h.advance(500)
  h.start(2); h.error(2); h.end(2, 'error'); h.idle()
  assert.deepEqual(kinds(h), ['error', 'error'])
}
// 4. Recovery in the next turn still notifies.
{
  const h = harness()
  h.start(1); h.error(1); h.end(1, 'error'); h.idle()
  h.start(2); h.end(2, 'completed'); h.idle()
  assert.deepEqual(kinds(h), ['error', 'completion'])
}
// 5. Goal completion replaces ordinary completion.
{
  const h = harness()
  h.start(1); h.end(1, 'completed'); h.goal('complete'); h.goal('complete'); h.idle()
  assert.deepEqual(h.sent, [{ kind: 'goal-complete', title: '目标已完成', subtitle: '部署任务', body: '完成部署', sessionId: 'demo' }])
}
// 6. Disabling goal completion does not disable ordinary completion.
{
  const h = harness({ notify: { goal: false, completion: true } })
  h.start(1); h.goal('complete'); h.end(1, 'completed'); h.idle()
  assert.deepEqual(kinds(h), ['completion'])
}
// 7. Blocking via goal and turn events only sends one alert, then recovers.
{
  const h = harness()
  h.goal('block', '等待输入'); h.start(1); h.end(1, 'blocked'); h.end(1, 'completed'); h.idle()
  assert.deepEqual(kinds(h), ['blocked'])
  h.start(2); h.end(2, 'completed'); h.idle()
  assert.deepEqual(kinds(h), ['blocked', 'completion'])
}
// 8. Approval pauses dedupe per ID and resume normally.
{
  const h = harness()
  const pause = id => h.notifier.onAgentPaused({ agent: h.agent, id })
  pause('pause-1'); pause('pause-1')
  h.notifier.onAgentResumed({ agent: h.agent, id: 'pause-1' })
  pause('pause-2')
  assert.deepEqual(kinds(h), ['user-action', 'user-action'])
  assert.equal(h.sent[0].subtitle, '部署任务')
  assert.match(h.sent[0].body, /确认或回答/)
}
// 9. Subagent events are ignored.
{
  const h = harness()
  const child = rootAgent('child')
  child.session.header = { delegationDepth: 1, parentSession: 'demo', origin: 'subagent' }
  h.notifier.onAgentError({ agent: child, turn: 1, error: '失败' })
  h.notifier.onSessionEvent(child.session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  h.notifier.onAgentStatus({ agent: child, status: 'idle' })
  h.notifier.onAgentPaused({ agent: child, id: 'pause' })
  h.notifier.onGoalChanged({ agent: child, change: { operation: 'complete', goal: {} } })
  assert.equal(h.sent.length, 0)
}
// 10. Cancellation and max-tokens outcomes are quiet.
{
  const h = harness()
  h.start(1); h.end(1, 'aborted'); h.idle()
  h.start(2); h.end(2, 'max-tokens'); h.idle()
  assert.equal(h.sent.length, 0)
}
// 11. Preview disabled, escaped JSON-safe strings, configuration switches.
{
  const h = harness({ responsePreview: false, notify: { error: false } })
  h.error(1); h.end(1, 'error'); h.idle()
  h.start(2); h.answer(2, [text('秘密测试内容')]); h.end(2, 'completed'); h.idle()
  assert.deepEqual(kinds(h), ['completion'])
  assert.doesNotMatch(h.sent[0].body, /秘密/)
  assert.equal(normalizeConfig({ sound: false }).sound, false)
  assert.equal(normalizeConfig({}).soundName, 'Glass')
  assert.equal(cleanText('标题 "A"\n路径 \\ 内容'), '标题 "A" 路径 \\ 内容')
  assert.equal(cleanText('🙂'.repeat(200), 180).length, 359)
}
// 12. No preview from old rounds, tool calls, interrupted output or reasoning.
{
  const h = harness()
  h.start(1); h.answer(1, [text('旧答案')]); h.end(1, 'completed'); h.idle()
  h.start(2); h.answer(2, [text('正在处理'), { type: 'tool-call', arguments: '数据' }])
  h.answer(2, [{ type: 'reasoning', text: '内部内容' }])
  h.end(2, 'completed'); h.idle()
  h.start(3); h.answer(3, [text('中断结果')], { interrupted: true }); h.end(3, 'completed'); h.idle()
  assert.deepEqual(kinds(h), ['completion', 'completion', 'completion'])
  for (const item of h.sent.slice(1)) assert.equal(item.body, '本轮任务已完成，点击通知查看结果。')
}

// 13. Missing or opaque autogenerated session titles must not add a subtitle.
{
  const h = harness()
  h.agent.session.id = 'session-123456789abcdef'
  h.agent.session.title = '会话 session-'
  h.agent.session.events = []
  h.start(1); h.answer(1, [text('测试已通过')]); h.end(1, 'completed'); h.idle()
  assert.deepEqual(h.sent, [{ kind: 'completion', title: '任务已完成', subtitle: '', body: '测试已通过', sessionId: 'session-123456789abcdef' }])
  h.agent.session.title = h.agent.session.id
  h.start(2); h.end(2, 'completed'); h.idle()
  assert.equal(h.sent[1].subtitle, '')
  h.agent.session.title = '真正的任务名称'
  h.start(3); h.end(3, 'completed'); h.idle()
  assert.equal(h.sent[2].subtitle, '真正的任务名称')
}

// 14. Privacy mode hides all task details, not just successful replies.
{
  const h = harness({ privacyMode: true })
  h.agent.session.title = '私人会话'
  h.start(1); h.answer(1,[text('私人回复')]); h.end(1,'completed'); h.idle()
  h.start(2); h.error(2, '私人错误'); h.end(2, 'error'); h.idle()
  h.start(3); h.goal('complete', '私人目标'); h.end(3,'completed'); h.idle()
  h.start(4); h.goal('block', '私人阻塞')
  h.notifier.onAgentPaused({agent:h.agent,id:'pause-private'})
  assert.deepEqual(kinds(h), ['completion','error','goal-complete','blocked','user-action'])
  assert.ok(h.sent.every(n => n.subtitle === '' && !n.body.includes('私人')))
  assert.ok(h.sent.every(n => n.sessionId === 'demo'))
}
// 15. Precise jump is separately configurable and does not affect visible content.
{
  const h = harness({ preciseJump: false })
  h.start(1); h.answer(1,[text('正常回复')]); h.end(1,'completed'); h.idle()
  assert.equal(h.sent[0].sessionId,'')
  assert.equal(h.sent[0].body,'正常回复')
}
// 16. Live schema values are read at each event, with no Host restart.
{
  let enabled=false, privacy=false
  const config={enabled:{get:()=>enabled},privacyMode:{get:()=>privacy},notify:{get:()=>({completion:true})}}
  const sent=[]
  const n=createTaskNotifier({send:p=>sent.push(p),getOptions:()=>normalizeConfig(config)})
  const agent=rootAgent('live')
  const finish=turn=>{
    n.onSessionEvent(agent.session,{type:'turn/start',data:{turn}})
    n.onSessionEvent(agent.session,{type:'assistant/message',data:{turn,message:{content:[text('不显示的答复')]}}})
    n.onSessionEvent(agent.session,{type:'turn/end',data:{turn,reason:{kind:'completed'}}})
    n.onAgentStatus({agent,status:'idle'})
  }
  finish(1); assert.equal(sent.length,0)
  enabled=true; privacy=true; finish(2)
  assert.equal(sent.length,1); assert.equal(sent[0].subtitle,''); assert.doesNotMatch(sent[0].body,/不显示/)
  privacy=false; finish(3); assert.equal(sent[1].body,'不显示的答复')
}
// 17. Navigation inbox is private, one-use, expiry checked and validates IDs.
{
  const directory=await mkdtemp(join(tmpdir(),'dsh-nav-test-'))
  try {
    const now=Date.now()
    const write=(sessionId,clickedAt)=>writeFile(join(directory,String(clickedAt)+'-'+randomUUID()+'.json'),JSON.stringify({sessionId,clickedAt}),{mode:0o600})
    await write('expired',now-11*60*1000)
    await write('../../invalid',now-2000)
    await write('session-actual-test',now)
    assert.equal(await consumeNavigation({directory,now:()=>now}),'session-actual-test')
    assert.equal(await consumeNavigation({directory,now:()=>now}),null)
  } finally { await rm(directory,{recursive:true,force:true}) }
}
// 18. The actual client bundle registers Settings and opens a clicked session
// only inside the local native desktop renderer (mocked DSH services).
{
  const source=await readFile(new URL('./client.js',import.meta.url),'utf8')
  for(const local of [true,false]) {
    let module, requested=0, registered=0, opened=[]
    const window={
      location:{protocol:local?'dsh-app:':'https:',hostname:local?'app':'remote'},
      dshDesktop:local?{}:undefined,
      __ModuleLoader__:{load:value=>{module=value}},
      setInterval:()=>42,clearInterval:()=>{},addEventListener:()=>{},removeEventListener:()=>{},
    }
    const document={visibilityState:'visible',hasFocus:()=>true,addEventListener:()=>{},removeEventListener:()=>{}}
    const ctx={
      locale:{bind:()=>key=>key,register:()=>()=>{}},
      configForms:{get:id=>{assert.equal(id,'macos-task-notify');return {}}},
      slots:{inject:(id,cb)=>cb(),register:options=>{assert.equal(options.id,'macos-task-notify');registered++;return ()=>{}}},
      effect:cb=>cb(),
      uiWorkspace:{openSession:async id=>{opened.push(id)}},
    }
    runInNewContext(source,{window,document,console,fetch:async(path,options)=>{
      assert.equal(path,'api/macos-task-notify/navigation');assert.equal(options.headers['x-dsh-notify-client'],'desktop')
      requested++;return {ok:true,json:async()=>({target:'session-click-test'})}
    }})
    assert.equal(module.id,'@local/dsh-macos-task-notify')
    module.factory(name=>{if(name==='react')return {createElement:()=>null};assert.equal(name,'@deepseek-ai/dsh-client-ui-primitives/client');return {Switch:()=>null,Menu:()=>null,Button:()=>null,IconChevronDownOutlineRegular:()=>null}}).apply(ctx)
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(registered,1);assert.equal(requested,local?1:0)
    assert.deepEqual(opened,local?['session-click-test']:[])
  }
}

// 19. Import the real host entry through the local linked installation.
// This catches missing DSH schema dependency resolution before a restart.
{
  const { Config, apply } = await import('./host.js')
  const config = Config({})
  const options = normalizeConfig(config)
  assert.equal(options.foregroundPolicy, 'important-only')
  assert.equal(options.privacyMode, false)
  assert.equal(options.preciseJump, true)
  const routes = []
  const listeners = []
  const ctx = {
    connection: { fetch: { register: route => { routes.push(route); return () => {} } } },
    effect: callback => callback(),
    on: name => listeners.push(name),
  }
  apply(ctx, config)
  assert.deepEqual(routes.map(x => x.path), ['/api/macos-task-notify/navigation','/api/macos-task-notify/test'])
  assert.ok(listeners.includes('turn/end') || listeners.includes('session/event'))
  const rejected = await routes[0].fetch(new Request('https://localhost/api/macos-task-notify/navigation', {method:'POST'}))
  assert.equal(rejected.status,403)
}

// 20. Render the actual settings component with a mock React/DSH renderer.
// Official Switch, Menu and Button primitives must be used for every control.
{
  let module, renderer
  const createElement = (type, props, ...children) => ({type,props:props||{},children,key:props?.key})
  const React = {
    createElement, useSyncExternalStore:(_subscribe,get)=>get(), useCallback:fn=>fn,
    useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],
    useRef:initial=>({current:initial}), useEffect:()=>{}, useId:()=>':test:',
  }
  const native={Switch:()=>null,Menu:()=>null,Button:()=>null,IconChevronDownOutlineRegular:()=>null}
  const window={
    location:{protocol:'dsh-app:',hostname:'app'},dshDesktop:{},
    __ModuleLoader__:{load:value=>{module=value}},
    setInterval:()=>1,clearInterval:()=>{},addEventListener:()=>{},removeEventListener:()=>{},
  }
  const document={visibilityState:'hidden',hasFocus:()=>false,addEventListener:()=>{},removeEventListener:()=>{}}
  const value={enabled:true,sound:true,soundName:'Glass',foregroundPolicy:'important-only',notify:{}}
  const form={getSnapshot:()=>({status:'ready',value,writable:true}),subscribe:()=>()=>{}}
  runInNewContext(await readFile(new URL('./client.js',import.meta.url),'utf8'),{window,document,console})
  module.factory(name=>name==='react'?React:(assert.equal(name,'@deepseek-ai/dsh-client-ui-primitives/client'),native)).apply({
    locale:{bind:()=>key=>key,register:()=>()=>{}},
    configForms:{get:()=>form},
    slots:{inject:(_id,callback)=>callback(),register:(_options,component)=>{renderer=component;return ()=>{}}},
    effect:fn=>fn(),uiWorkspace:{},
  })
  const root=renderer()
  const collected=[]
  function walk(node) {
    if(Array.isArray(node)){node.forEach(walk);return}
    if(!node||typeof node!=='object')return
    collected.push(node)
    if(typeof node.type==='function'&&!Object.values(native).includes(node.type))walk(node.type(node.props))
    for(const child of node.children||[])walk(child)
  }
  walk(root)
  assert.equal(collected.filter(n=>n.type===native.Switch).length,10)
  const menus=collected.filter(n=>n.type===native.Menu)
  assert.equal(menus.length,2)
  for(const menu of menus) {
    assert.equal(menu.props.selection,'check')
    assert.equal(menu.props.portal,true)
    assert.equal(menu.props.anchor.type,'button')
    assert.equal(menu.props.anchor.props['aria-haspopup'],'menu')
  }
  assert.ok(menus.some(n=>n.props.selectedId==='important-only'))
  assert.ok(menus.some(n=>n.props.selectedId==='Glass'))
  assert.equal(collected.filter(n=>n.type===native.Button).length,1)
  assert.equal(collected.filter(n=>n.type==='select'||n.type==='input').length,0)
}

console.log('✓ 20 组通知、隐私、配置、跳转及原生设置控件测试全部通过')
if (process.argv.includes('--send')) {
  await sendMacNotification('任务已完成', '通知助手已更新，点击通知即可打开 DeepSeek Harness。', { subtitle: '', sound: true, soundName: 'Glass' })
  console.log('✓ macOS 通知请求已成功提交')
}

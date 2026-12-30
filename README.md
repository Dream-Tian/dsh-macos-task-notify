<div align="center">
  <img src="./icon.svg" alt="macOS 任务通知" width="72" height="72" />
  <h1>macOS 任务通知</h1>
  <p>为 DeepSeek Harness 提供原生 macOS 任务提醒。</p>
  <p>
    <code>macOS</code> · <code>DeepSeek Harness 0.4.x</code> · <code>v0.3.1</code>
  </p>
</div>

任务跑完了，不必一直盯着窗口。插件会在顶层任务完成、出错、被阻塞或需要你操作时，通过 macOS 通知中心提醒你。它使用 DeepSeek Harness 的原版图标和官方风格设置界面，在系统允许后还可以点击通知跳回对应会话。

## ✨ 功能

- **原生通知**：使用 macOS Notification Center，显示 DeepSeek Harness 图标、任务状态和相关内容，而非脚本编辑器通知。
- **精确跳转**：点击通知可打开对应的 DSH 会话；不存在或无法定位目标时，仍可打开 DSH。
- **智能提醒**：根据 DSH 是否位于前台决定是否提醒，减少不必要的通知。
- **设置面板**：通过「设置 → 任务通知」实时调整通知类型、前台策略、提示音、回复摘要和隐私模式。开关、下拉菜单与按钮使用 DSH 官方组件，兼容其主题配色。
- **隐私模式**：隐藏会话名称、回复、错误及目标详情，仅保留任务状态和通用提示。
- **去重与过滤**：同一会话、同一轮次的重复事件只提醒一次；子代理不独立发通知。
- **完全本地**：插件不请求网络、不调用模型、不修改 DeepSeek Harness 官方应用。

## 📦 安装

### 环境要求

- macOS，已安装并初始化 DeepSeek Harness 桌面版。
- 本机可运行 Node.js 与 Swift 编译器（Xcode Command Line Tools）。
- 已在 Apple Silicon Mac、DeepSeek Harness **0.4.0-rc.2** 和 Node.js 24 环境测试。其他 DSH 版本未逐一验证。

在终端中可运行 `node --version`、`swiftc --version` 检查本机环境。若缺少 Swift 编译工具，可按照 macOS 提示安装 Command Line Tools。

### 1. 下载并构建

```bash
git clone https://github.com/Dream-Tian/dsh-macos-task-notify.git
cd dsh-macos-task-notify

npm run build:macos
```

构建脚本会在插件目录生成隐藏辅助应用 `native/DeepSeek Harness Notify.app`，并对它进行本地临时签名。图标来自你已经安装的 DeepSeek Harness.app。

> 辅助应用在本机生成，生成的 .app、官方 DSH 图标二进制及系统提示音文件不随仓库分发。因此请先克隆并构建，不要直接通过 GitHub 地址安装未经本地构建的插件。

### 2. 添加到 DeepSeek Harness

1. 在终端运行 `pwd`，复制插件目录的完整路径。
2. 打开 DeepSeek Harness，进入 **插件 → 添加插件**。
3. 输入刚才复制的本地插件目录路径并安装。
4. 安装完成后，重启 DeepSeek Harness。

### 3. 授予 macOS 通知权限

首次使用时，macOS 可能要求允许「DeepSeek Harness 通知」发送通知。也可主动运行：

```bash
npm run notifications:status
npm run notifications:authorize
```

根据系统提示允许通知；在「系统设置 → 通知 → DeepSeek Harness 通知」中，可以继续设置横幅、声音及锁屏预览。

### 4. 发送测试通知

进入 **设置 → 任务通知 → 通知测试 → 发送测试通知**。这条测试通知不受前台过滤策略限制，方便检查通知权限与显示效果。

也可从终端测试：

```bash
node self-test.mjs --send
```

## 🔔 通知类型

| 事件 | 通知标题 | 正文（非隐私模式） |
| --- | --- | --- |
| 顶层任务完成且 Agent 回到空闲 | 任务已完成 | 本轮最后一段已完成的公开回复摘要 |
| 本轮任务出错 | 任务出错 | 错误摘要 |
| 任务或目标被阻塞 | 任务被阻塞 | 目标或阻塞提示 |
| 目标完成 | 目标已完成 | 目标描述 |
| 等待审批、确认或回答 | 需要你操作 | 提示确认或回答 |

通知不会包含模型推理、工具调用参数、工具结果或历史回答。没有有效的会话名称时直接省略副标题，不显示内部 session ID。

主动取消、达到输出上限和子代理活动保持静默。任务完成通知与目标完成通知按轮次协调，避免同一结果重复提醒；关闭目标完成通知时，普通任务完成通知仍可发送。

## ⚙️ 设置说明

在 DSH 的 **设置 → 任务通知** 中修改选项，设置会实时保存，日常调整无需重启。

### 前台提醒策略

| 选项 | DSH 在前台 | DSH 在后台 |
| --- | --- | --- |
| 全部提醒 | 按通知类型开关提醒 | 按通知类型开关提醒 |
| **仅重要事件（默认）** | 出错、阻塞、需要操作 | 按通知类型开关提醒 |
| 仅后台提醒 | 不弹通知 | 按通知类型开关提醒 |

### 隐私模式

开启后，通知仅显示任务状态和通用说明，不显示会话名称、回复摘要、错误细节或目标内容。精确跳转仍可使用；内部会话 ID 只用于导航，不显示在通知横幅中。

「回复摘要」选项只控制成功任务的回复预览。开启隐私模式后，该选项暂时不可用。

> 隐私模式只影响以后发送的通知，无法追回已经显示的旧通知。还可以在 macOS 系统通知设置中关闭锁屏通知预览。

### 配置文件

插件的默认设置位于 `cordis.patch.yml`。一般无需手动编辑，可直接通过 DSH 设置面板修改。

```yaml
- insert:
    - id: macos-task-notify
      name: '@local/dsh-macos-task-notify'
      config:
        enabled: true
        sound: true
        soundName: Glass
        responsePreview: true
        privacyMode: false
        preciseJump: true
        foregroundPolicy: important-only
        notify:
          completion: true
          error: true
          blocked: true
          goal: true
          userAction: true
```

`foregroundPolicy` 可用值为 `always`、`important-only` 和 `background-only`。所有配置项均支持实时修改。

## 🛠️ 更新与测试

保持本地目录式安装时，拉取最新版后重启 DSH 即可。若原生助手源代码有变动，请先重新构建。

```bash
git pull --ff-only
npm run build:macos
npm test
```

### 测试命令

| 命令 | 用途 |
| --- | --- |
| `npm run build:macos` | 构建并签名本地原生通知助手 |
| `npm test` | 运行 20 组逻辑、隐私、配置、跳转及官方控件回归，不发真实通知 |
| `npm run notifications:status` | 查询原生通知助手的系统授权状态 |
| `npm run notifications:authorize` | 申请系统通知权限 |
| `node self-test.mjs --send` | 额外发送一条真实的本地测试通知 |

完整测试需要本机已安装、初始化 DSH 桌面版，以验证实际 Host 入口及其 Schema 依赖。

## 💡 常见问题

**任务结束后为什么没有弹通知？**

检查「启用任务通知」和对应通知类型是否打开，以及前台策略是否抑制了本次事件。默认策略在 DSH 前台不会提醒普通任务完成；同时确认 macOS 通知权限和专注模式。

**提示原生通知助手未构建？**

在插件实际安装的本地源目录运行 `npm run build:macos`，再重启 DSH。构建需要本机的 Swift 编译器，以及安装在 `/Applications` 或用户应用目录中的 DeepSeek Harness.app。

**点击通知为什么只打开了 DSH？**

精确跳转要求 DSH 桌面客户端已加载本插件，并且会话仍可访问。点击请求只保留 10 分钟且消费一次；远程 Web 客户端不参与本机通知导航。

**插件会读取历史会话或调用模型生成摘要吗？**

不会。通知内容来自当前任务已完成的公开回复和现有事件数据，经过长度限制后显示。不存在额外模型请求。

## 🧩 项目结构

```text
dsh-macos-task-notify/
├── host.js            # DSH Host 入口、实时配置和本地接口
├── index.js           # 事件状态机、去重和隐私处理
├── client.js          # 官方风格设置面板与桌面会话导航
├── navigation.js      # 本地一次性点击请求队列
├── native/
│   ├── notify.swift   # 原生通知、提示音与前台判断
│   ├── build.mjs      # 构建本地辅助应用
│   └── permission.mjs # 通知权限检查和申请
├── locale/            # 中英文插件元信息
├── cordis.patch.yml   # DSH 插件配置
└── self-test.mjs      # 自动化回归测试
```

原生助手将点击产生的内部会话 ID 写入本机私有临时队列，DSH 桌面前端通过已认证的 Host 接口消费后调用官方会话导航接口。通知正文不会写入这条导航队列。

## 📌 关于

本项目是 DeepSeek Harness 的非官方本地插件，独立于 DeepSeek Harness 官方应用。DSH 的名称和原版应用图标归其权利人所有；辅助应用只在安装者本机构建。

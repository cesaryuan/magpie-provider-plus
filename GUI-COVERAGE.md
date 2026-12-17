# 原生界面覆盖核对

核对版本为 [Magpie v0.1.6649](https://github.com/yetone/magpie/tree/1761287116d874353088dd8be01410218b099fd8)。本表依据该版本的编辑控件和保存逻辑，供后续升级时复核。控件是否出现取决于操作系统、网关模式、客户端、协议、供应商类型和已启用的内置插件。

## 分类方法

- **未见入口** 表示在本版官方桌面或 Web 界面未找到可直接修改这一配置的控件。读取、显示、保留旧值和 CLI 可写都不足以证明有 GUI 控件。
- **扩展取值** 表示原生页面已有相应设置，插件允许填写预设以外的值。原生菜单有时会显示通过其他方式写入的当前值。
- **原生已有** 表示核实了可编辑入口。切到「全部设置」可见，将鼠标悬停在标签上可查看入口提示。
- **未单独核实** 表示该文件字段只列入完整视图。不能据此判断是否有原生控件。
- **原生目录** 单独列出本版支持的官方设置命令字段，不计入补充设置。官方有[设置键一致性测试](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/cli/settings_parity_test.go#L101-L143)，检查设置命令与原生页面保存的键是否对应。测试不保证每个键在所有模式下都有独立开关。

## 未见直接编辑入口

| 对象 | 选项 | 源码依据 |
|---|---|---|
| 全局 | Claude Code 最大并发进程 `claude-code runs` | [合并设置时保留文件中已有的并发值](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/settingsapi/settingsapi.go#L484) |
| 自定义供应商 | `codex=as-sent`、`additional-tools`、`patience`、`quota-rest`、`rest-cap` | [供应商编辑器保存时保留旧值](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/providers.go#L3448-L3491) |
| 旧版 Antigravity | `prompt=as-written` | [历史记录的提示词选项](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/providers.go#L3469-L3473) |
| 自定义供应商 | `refresh-every`、`auto-include` | [刷新计划和自动选择规则由 CLI 设置](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/providers.go#L3613-L3615) |
| 自定义供应商 | `family`、`website`、`keys` 管理页地址 | [官方编辑器不提供这些字段](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/providers.go#L3636-L3642) |
| Agent | 直接编辑 `visible` 的供应商、组及 family 名单 | [CLI 可填写过滤名单](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/cli/visible_cli.go#L17-L39)。[官方界面能勾选单个模型并放宽已有过滤](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/agent_models_kept_test.go#L15-L20)，两项操作范围不同 |
| 模型 | `model wire` 的上游模型名称映射 | [上游名称与对外模型 ID 的区别](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/settings/settings.go#L1760-L1782)。模型显示名和上游请求名分别存储 |
| 路由组 | 组的 `family` 及 `intent-sure` 置信度阈值 | [原生编辑器保存时沿用已有值](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/routing/client.js#L15016)，[CLI 可修改阈值](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/cli/groups_cli.go#L638-L652) |
| 文件模式 | `fetchPrivate`、`usageAliases` | [私有地址配置只在文件中设置](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/settings/settings.go#L468-L475)，[用量别名的定义](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/settings/settings.go#L1799-L1806)。用量别名只影响统计分组 |

## 原生界面有控件，插件扩展可选值

| 选项 | 官方界面 | 插件补充 |
|---|---|---|
| 搜索结果数量 | [3、6、10、15、20](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/search/settings.js#L191-L202) | 1 至 20 的任意整数 |
| Codex 等待周额度自然恢复 | [关闭、3、6、12、24、48、72 小时](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/autoresetown.js#L139-L177) | 1 至 168 的任意整数小时 |
| 供应商明确限流后的等待上限 | [上游时间、5 分钟、30 分钟、2 小时](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/limitrest.js#L18-L27) | 自定分钟数 |
| Agent 压缩百分比 | [默认及 50、60、65、70、75、80、85、90%](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/agentcompact.js#L198-L229) | 1 至 99 的任意整数百分比 |
| MCP 空闲时间 | [保持运行开关](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/library/client.js#L6695-L6703) | 填写空闲保留秒数 |

## 容易混淆的原生功能

- 供应商的 [User-Agent](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/app.js#L10292-L10293)、[流式请求和错误处理](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/passerrors.js#L16-L29)、[原生压缩](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/app.js#L10895-L10901)、[原地重试](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/limitrest.js#L30-L43) 已有入口。普通失败退避上限 `rest-cap` 和明确限流的 `limit-rest-cap` 是两项设置。
- Agent 的[独立窗口](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/agentwindow.js#L13-L31)、[模型名称格式](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/agentsuffix.js#L9-L23)、[跟随供应商勾选](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/agentjoin.js#L1-L20) 已有入口。Orca 的 [Codex TUI 标识](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/settings/settings.go#L1341-L1345) 也已有入口，与供应商原样转发分开。
- 路由组的[成员已满时等待](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/routing/client.js#L13765-L13772)、[分类器图片](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/routing/client.js#L14760)、[推理策略](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/routing/client.js#L14889-L14895) 都有控件。
- 资源库的[工具调用超时](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/library/client.js#L6706-L6715)、[启动超时](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/library/client.js#L6814-L6818)、[记忆摘要与原因](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/library/client.js#L1856-L1887) 和[技能路由](https://github.com/yetone/magpie/blob/1761287116d874353088dd8be01410218b099fd8/internal/gui/assets/plugins/library/client.js#L11582-L11595) 已有入口。

筛选规则维护在 [editor/coverage.js](editor/coverage.js)。原生新增入口后应重新核对，并按实际支持范围更新标记。

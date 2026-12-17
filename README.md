# 供应商高级设置 · Magpie Provider Plus

在 Magpie 中编辑自定义供应商的高级选项。适配 Windows 上的 Magpie v0.1.6649，使用 Magpie 的插件宿主和本机 CLI，无需单独安装 npm 依赖。

## 安装

将 ZIP 解压到一个长期保留的目录。在包含 `magpie-provider-plus` 文件夹的目录打开 PowerShell，执行

```powershell
$plugin = (Resolve-Path '.\magpie-provider-plus').Path
magpie plugin add $plugin
magpie plugin list
```

路径须指向含 `package.json` 的文件夹。Magpie 会引用该目录，请保留文件夹。如果看不到入口，完全退出并重新打开 Magpie。

## 使用

1. 新供应商先在 Magpie 自带的编辑器中保存。若要配置 Codex，供应商需要有 Responses 地址，或使用 Remote Magpie 预设。
2. 右键目标供应商，点击 **供应商高级设置**。也可从侧栏 **插件 → 供应商高级设置** 进入，再用右上角下拉框核对供应商名称和 ID。
3. 要让支持原生 Codex 的上游收到 Codex 原有的请求格式，打开 **原样转发 Codex 请求**，把 **动态加载的工具** 留在 **跟随 Magpie**。点击 **保存设置** 或在插件内按 Ctrl+S。看到「已保存并核对设置」表示已读回保存结果。
4. 在桌面版的已有供应商编辑器中，也可展开 **更多设置 → 编辑高级设置**。插件面板与主编辑器分开保存，建议先保存常规设置再编辑高级设置。Web 版的嵌入面板只提供入口提示，请用右键或侧栏。

**撤销改动** 只撤销本次尚未保存的内容。要恢复已保存的 Codex 转发行为，关闭开关再保存。插件没有改写请求的运行时逻辑，具体转发行为由当前 Magpie 版本及上游协议决定。

## 可编辑项

| 选项 | 对应 CLI 设置 | 用途 |
| --- | --- | --- |
| 原样转发 Codex 请求 | `codex=as-sent/default` | 控制 Codex 的 Responses 请求适配。仅在上游支持该格式时开启 |
| 动态加载的工具 | `additional-tools=default/on/off` | 将 Claude Code 工具搜索结果转为 Responses 时，跟随默认、用 `additional_tools` 保留加载位置，或合并到顶层 `tools` |
| 自动刷新 | `refresh-every` | 最短 10 分钟。首次指定后，CLI 只支持改为其他周期或手动刷新 |
| 自动勾选模型 | `auto-include` | 每行一个通配符或正则，如 `gpt-*`、`re:gpt-.*`。保存会立即选中匹配项，清空规则会保留已选模型 |
| 繁忙时额外等待 | `patience` | 直连供应商时的额外等待，可设为默认、关闭或 1 至 240 秒 |
| 额度耗尽后恢复 | `quota-rest` | 上游未给出恢复时间时，按时长或每日时刻恢复，如 `6h`、`00:00+08:00` |
| 连续失败的退避上限 | `rest-cap` | 默认、关闭普通失败退避，或 1 分钟到 8 天。明确限流和额度耗尽仍会暂停 |
| 模型分类标签 | `family` | 供模型可见性规则使用 |
| 供应商网站 | `website` | 公开网站地址 |
| 密钥管理页面 | `keys` | 仅填公开的管理页面 URL，请勿填写 API 密钥或携带凭据的链接 |

仅有 Chat 地址的供应商会隐藏 Responses 专属选项。普通订阅账号通常没有可编辑项。若配置中保留了旧版内置 `antigravity` 记录，插件另提供 `prompt=as-written/default`，社区插件可能自行处理系统提示词。

## 数据和保存

- 读取 Magpie 的 `providers.json`，页面仅接收供应商标识、名称和相关设置。插件不把 API 密钥字段传给页面，不读取聊天记录，不向模型发送测试请求。
- 只提交改动的字段，通过当前 Magpie 可执行文件调用 `provider` 子命令。保存前检查可见字段有无变化，保存后读回结果。如果遇到其他窗口的修改，请先复制需要保留的草稿，再刷新。
- 一次保存可能执行多条命令，已成功的命令会保留。部分失败时请核对提示和剩余改动，再重试。
- 插件宿主以当前用户权限运行。页面服务默认监听 `127.0.0.1:43967`，仅限本机回环地址。同一台机器上的其他进程也可能访问这项服务，请在可信设备上使用。通过 Magpie Web 使用时，编辑的配置位于 Web 服务所在的电脑。
- 在上面安装时的 PowerShell 窗口中，如端口被占用，可执行下方命令改为 43968，然后重启 Magpie。若另开窗口，请先重新设置 `$plugin` 为安装目录的绝对路径。

```powershell
magpie plugin options $plugin '{"port":43968}'
```

## 卸载

在同一 PowerShell 窗口执行

```powershell
magpie plugin rm $plugin
```

卸载后已保存的供应商设置仍然有效。如需恢复原值，请在卸载前改回并保存。

## 验证范围

在独立配置目录和模拟供应商上验证了本地插件安装、Magpie Web 右键入口、CLI 写入和读回。桌面嵌入面板使用 Chromium 和 Magpie 官方页面桥接脚本模拟验证，尚未在真实 WebView2 窗口中验证。

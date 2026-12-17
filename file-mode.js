// 文件模式只编辑 schema.json 明确收录的字段，需先从本机配置目录取得临时码。
import { randomBytes } from "node:crypto";
import { readFile, writeFile, unlink, lstat, rename } from "node:fs/promises";
import { join, dirname } from "node:path";
import { configFile, versionOf, Notice } from "./runtime.js";
import { names } from "./names.js";
import schema from "./schema.json" with { type: "json" };

let challenge, grant;
const codeName = "settings-plus-code.txt";
const labels = {
  fetchPrivate: "允许从私有网络读取的地址",
  orcaCodexAsTUI: "Orca 使用 Codex TUI 标识",
  claudeRunsMost: "Claude Code 最大并发进程",
  claudeCodeNoDownload: "禁用 Claude Code 自动下载",
  modelWires: "上游模型名称映射",
  usageAliases: "用量统计别名",
  disabledModels: "禁用模型模式",
  modelIDs: "模型 ID 映射",
  codexAsSent: "原样转发 Codex 请求",
  additionalTools: "保留工具加载位置",
  additionalToolsOff: "合并到顶层工具列表",
  codexAsyncCompact: "Codex 后台压缩",
  codexAsyncCompactPercent: "后台压缩百分比",
  codexCompactModel: "Codex 压缩模型",
  codexSubagentModel: "Codex 子 Agent 模型",
  codexTitles: "Codex 标题生成模型",
  codexClient: "Codex 客户端标识",
  codexServiceTier: "Codex 服务等级",
  gatewayMode: "Web 网关视图",
  bareModelIDs: "同时列出裸模型 ID",
  bareModelIDsOnly: "仅列出裸模型 ID",
  agentContexts: "各客户端模型窗口",
  mcpTelemetry: "MCP 遥测",
  codexAutoReview: "Codex 自动审查模型",
  searchFetch: "联网搜索抓取页面",
  limitRestCap: "限流等待上限（分钟）",
  restCap: "普通退避上限（分钟）",
  patience: "繁忙等待（秒）",
  intentSure: "意图置信度",
  waitFull: "并发满时等待",
  weights: "成员权重",
  family: "分类标签",
  modelTiers: "模型速度",
  modelEffortOverrides: "推理档位覆盖",
  modelAPIs: "模型协议",
  modelImages: "模型图像能力",
};

/** 一次性验证码不通过 HTTP 返回。五分钟后或成功使用后失效。 */
export async function unlock({ action, code, ticket }) {
  const path = join(dirname(configFile()), codeName);
  if (action === "lock") {
    if (grant && ticket === grant.ticket) grant = null;
    return {};
  }
  if (action === "issue") {
    if (!challenge || challenge.until < Date.now()) {
      const value = randomBytes(8).toString("hex");
      await replace(path, value + "\n");
      challenge = { value, until: Date.now() + 300000 };
    }
    return { file: codeName };
  }
  if (!challenge || challenge.until < Date.now() || challenge.value !== code)
    throw new Notice("验证码无效或已过期，请重新获取。");
  challenge = null;
  grant = { ticket: randomBytes(32).toString("hex"), until: Date.now() + 900000 };
  await unlink(path).catch(() => {});
  return grant;
}

/** 防止插件的普通页面服务获得通用文件编辑权限。 */
function authorize(ticket) {
  if (!grant || grant.ticket !== ticket || grant.until < Date.now())
    throw new Notice("文件模式已锁定，请重新验证。");
}

/** 仅替换固定路径的普通文件，临时文件放在同一目录。 */
async function replace(path, content, before) {
  const temp = path + "." + randomBytes(10).toString("hex") + ".tmp";
  await writeFile(temp, content, { flag: "wx", mode: 0o600 });
  try {
    if (before !== undefined && (await readFile(path, "utf8")) !== before)
      throw new Notice("文件已被其他程序更新，请刷新后再保存。");
    await rename(temp, path);
  } finally {
    await unlink(temp).catch(() => {});
  }
}

/** 未编辑字段里的长整数必须按原精度保留，包括时间戳。 */
function decodeFile(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ""), (k, v, ctx) => {
    if (typeof v !== "number" || Number.isSafeInteger(v)) return v;
    if (!ctx?.source || !JSON.rawJSON) throw new Notice("当前 Bun 不能保留原始数字精度，已停止文件编辑。");
    return JSON.rawJSON(ctx.source);
  });
}

/** 选择目标只允许已存在的 ID，文件名与 JSON 路径由服务端决定。 */
async function loadObject(id = "settings") {
  const providerFile = configFile();
  const path = id === "settings" ? join(dirname(providerFile), "settings.json") : providerFile;
  let root, text;
  try {
    if (!(await lstat(path)).isFile()) throw new Notice("文件模式只接受普通文件。");
    text = await readFile(path, "utf8");
    root = decodeFile(text);
  } catch (err) {
    if (err instanceof Notice) throw err;
    throw new Notice("无法读取配置，请确认文件已生成，且格式正确。");
  }
  const list = [
    { id: "settings", name: "全局 · settings.json" },
    { id: "routing", name: "自动路由与排序" },
  ];
  let p = root;
  if (id === "settings") {
    try {
      p = JSON.parse((await readFile(providerFile, "utf8")).replace(/^\uFEFF/, ""));
    } catch {
      p = {};
      list.pop();
    }
  }
  const targets = new Map([
    ["settings", root],
    ["routing", root],
  ]);
  for (const kind of ["provider", "group"]) {
    for (const row of p[kind + "s"] || []) {
      if (!row.id || (row.hidden && kind === "group" && !row.members)) continue;
      const key = kind + ":" + row.id;
      list.push({ id: key, name: (kind === "provider" ? "供应商 · " : "路由组 · ") + (row.name || row.id) });
      targets.set(key, row);
    }
  }
  const target = targets.get(id),
    kind = id.split(":")[0];
  if (!target || !Object.hasOwn(schema, kind) || Array.isArray(root) || typeof root !== "object")
    throw new Notice("配置目标不存在。");
  return { path, root, text, list, target, kind };
}

/** 显示原始存储值。空控件表示移除该项，布尔值区分未设置与显式关闭。 */
function props(key, type, target) {
  const v = target[key];
  const simple = type.replace(/^\*/, "");
  const choices = {
    codexClient: [
      ["", "默认 · CLI"],
      ["desktop", "桌面客户端"],
    ],
    codexServiceTier: [
      ["", "跟随客户端"],
      ["default", "标准"],
      ["priority", "快速"],
      ["ultrafast", "超快速"],
    ],
    codexOpen: [
      ["", "自动"],
      ["app", "桌面应用"],
      ["terminal", "终端"],
    ],
    gatewayMode: [
      ["", "自动"],
      ["on", "仅网关"],
      ["off", "完整界面"],
    ],
  };
  const kind =
    choices[key] ||
    (simple === "bool"
      ? [
          ["", "未设置"],
          ["true", "开启"],
          ["false", "关闭"],
        ]
      : simple === "string"
        ? "留空移除"
        : /^(int|float)/.test(simple)
          ? "数值"
          : "lines");
  const value = v == null ? "" : simple === "string" ? v : JSON.stringify(v, null, 2);
  if (Array.isArray(kind) && !kind.some(([val]) => val === value)) kind.push([value, value]);
  const section =
    names[key]?.[0] ||
    (/^(codex|claude|orca|desktop|agy|dsh)/i.test(key)
      ? "客户端定制"
      : /^(model|agent|visible|picked|disabled|fast|ultra|usageAliases)/i.test(key)
        ? "模型与可见范围"
        : "其他配置");
  const help =
    key === "fetchPrivate"
      ? "仅填写可信的主机或地址。此项会允许请求或供应商指定的 URL 访问所列私有网络。"
      : key === "orcaCodexAsTUI"
        ? "改变 Orca 请求的客户端标识，原样转发由供应商的 codexAsSent 单独决定。"
        : "";
  return {
    key: "raw_" + key,
    label: labels[key] || names[key]?.[1] || key,
    code: labels[key] || names[key] ? key : type,
    kind,
    section,
    help: help + " " + (v == null ? "未写入" : "已写入") + " · " + type + (kind === "lines" ? " · JSON" : ""),
    value,
  };
}

/** 页面不接收文件全文，只有指定配置对象中允许编辑的值。 */
export async function fileList({ ticket, id }) {
  authorize(ticket);
  id = id || "settings";
  const { list, text, target, kind } = await loadObject(id);
  const view = list.find((row) => row.id === id);
  view.values = {};
  view.fields = [];
  view.version = versionOf({ id, text });
  for (const [key, type] of Object.entries(schema[kind])) {
    const { value, ...field } = props(key, type, target);
    if (typeof value !== "string" || value.length > 16000) continue;
    view.values[field.key] = value;
    view.fields.push(field);
  }
  return { list };
}

/** 递归检查本版允许的 Go 基本类型、列表和映射。 */
function valid(value, type) {
  if (type.startsWith("*")) return valid(value, type.slice(1));
  if (type.startsWith("[]")) return Array.isArray(value) && value.every((v) => valid(v, type.slice(2)));
  if (type.startsWith("map[string]"))
    return (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.values(value).every((v) => valid(v, type.slice(11)))
    );
  if (type === "bool") return typeof value === "boolean";
  if (type === "string") return typeof value === "string";
  if (type === "float64") return Number.isFinite(value);
  return (type === "int" || type === "int64") && Number.isSafeInteger(value);
}

/** 通过白名单定位单项或多项修改，先备份再替换，最后核对完整写入内容。 */
export async function fileSave(data) {
  const { ticket, id, version, changes } = data;
  authorize(ticket);
  const { root, text, path, target, kind } = await loadObject(id);
  if (version !== versionOf({ id, text })) throw new Notice("配置文件已变动，请刷新后重新编辑。");
  if (!changes || !Object.keys(changes).length) throw new Notice("没有可保存的修改。");
  for (const [k, input] of Object.entries(changes)) {
    const key = k.slice(4),
      type = schema[kind][key];
    if (
      !k.startsWith("raw_") ||
      !Object.hasOwn(schema[kind], key) ||
      typeof input !== "string" ||
      input.length > 16000
    )
      throw new Notice("不允许编辑这个字段。");
    if (!input.trim()) {
      delete target[key];
      continue;
    }
    let value;
    try {
      value = type === "string" ? input : JSON.parse(input);
    } catch {
      throw new Notice(key + " 需要有效的 JSON 值。");
    }
    if (!valid(value, type)) throw new Notice(key + " 的值必须符合 " + type + "。");
    if (key === "port" && (value < 1 || value > 65535)) throw new Notice("端口应为 1 至 65535。");
    target[key] = value;
  }
  if (kind === "provider" && target.additionalTools && target.additionalToolsOff)
    throw new Notice("additionalTools 与 additionalToolsOff 不能同时开启。");
  const output = JSON.stringify(root, null, 2) + "\n";
  await replace(path + ".settings-plus.bak", text);
  await replace(path, output, text);
  if ((await readFile(path, "utf8")) !== output) throw new Notice("保存后文件再次发生变化，请刷新核对。");
  return fileList(data);
}

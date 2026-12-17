// 对照 v0.1.6649 的编辑控件和写入路径。未知字段不能自动算作 GUI 缺口。
const guiGaps = {
  general: ["runs"],
  provider: [
    "codex",
    "tools",
    "prompt",
    "refresh",
    "rules",
    "patience",
    "quota",
    "cap",
    "family",
    "website",
    "keysUrl",
  ],
  agent: ["visible"],
  model: ["wire"],
  group: ["family", "sure"],
  library: [],
};
const guiPartial = {
  general: {
    searchCount: "原生搜索页提供 3、6、10、15、20。这里可填 1 到 20。",
    wait: "原生菜单提供关闭及 3、6、12、24、48、72 小时。这里可指定其他整点小时数。",
  },
  provider: { limit: "原生编辑器提供跟随上游、5 分钟、30 分钟和 2 小时。这里可指定其他时长。" },
  agent: { pct: "原生菜单提供 50、60、65、70、75、80、85、90%。这里可填其他整数百分比。" },
  library: { idle: "原生界面可切换保持运行。这里还能指定空闲多少秒后结束服务。" },
};
const guiControls = {
  general: {
    download: "Claude Code 设置",
    discovery: "隐私设置",
    suffix: "常规设置",
    contextCap: "网关设置",
    all: "网关设置",
    compact: "Agent 的长对话设置",
    autoGroup: "自动路由组设置",
    one: "自动路由组设置",
    skip: "自动路由组设置",
    lead: "Codex 自动重置",
    days: "Codex 自动重置",
  },
  provider: {
    ua: "供应商高级设置",
    stream: "供应商高级设置",
    errors: "供应商高级设置",
    compaction: "供应商压缩设置",
    listed: "供应商模型列表",
    first: "供应商等待设置",
    retry: "供应商重试设置",
  },
  agent: {
    picked: "Agent 模型列表",
    join: "Agent 模型列表",
    suffix: "Agent 详情",
    threshold: "Agent 长对话设置",
    windows: "Agent 上下文窗口",
  },
  model: {
    name: "供应商的模型设置",
    api: "供应商的模型设置",
    tier: "模型服务速度",
    context: "模型上下文窗口",
    output: "模型输出上限",
    vision: "模型视觉能力",
    levels: "模型推理档位",
  },
  group: {
    listed: "路由组高级设置",
    wait: "路由组高级设置",
    speed: "路由组速度",
    context: "路由组高级设置",
    compact: "路由组高级设置",
    output: "路由组高级设置",
    levels: "路由组推理档位",
    classifier: "路由组分类器",
    effort: "路由组推理强度",
    image: "路由组分类器",
  },
  library: {
    memory: "资源库的记忆设置",
    why: "资源库的记忆设置",
    hub: "资源库的 MCP 路由",
    skills: "资源库的技能路由",
    routerName: "资源库的技能路由",
    timeout: "MCP 服务编辑器",
    "call-timeout": "MCP 服务编辑器",
  },
};
const fileGuiGaps = {
  settings: ["fetchPrivate", "claudeRunsMost", "modelWires", "usageAliases", "visible"],
  provider: [
    "codexAsSent",
    "additionalTools",
    "additionalToolsOff",
    "promptAsWritten",
    "refreshEvery",
    "autoInclude",
    "patience",
    "quotaRest",
    "quotaResetAt",
    "restCap",
    "family",
  ],
  group: ["family", "intentSure"],
};
const fileGuiPartial = {
  settings: {
    searchCount: guiPartial.general.searchCount,
    codexResetWait: guiPartial.general.wait,
    agentCompactPcts: guiPartial.agent.pct,
  },
  provider: { limitRestCap: guiPartial.provider.limit },
};
const fileGuiKnown = {
  settings: [
    "orcaCodexAsTUI",
    "codexClient",
    "codexAsyncCompact",
    "codexAsyncCompactPercent",
    "agentContexts",
    "agentSuffix",
    "contextCap",
    "contextCapAll",
    "codexResetLead",
    "codexResetDaysLeast",
    "codexResetDaysMost",
  ],
  provider: [
    "magpieUserAgent",
    "streamOff",
    "passErrors",
    "nativeCompaction",
    "unlisted",
    "firstToken",
    "retryInPlaceOff",
  ],
  group: [
    "waitFull",
    "classifyImage",
    "context",
    "output",
    "compact",
    "speed",
    "effort",
    "levels",
    "classifier",
    "classifierMore",
    "unlists",
  ],
  routing: ["noAutoGroups", "autoGroupsOfOne", "autoGroupSkip"],
};

/** 以对象类型和字段名共同定位，避免把供应商和路由组的同名配置混淆。 */
function guiCoverage(scope, id, key) {
  if (scope === "catalog") return ["catalog", "原生目录", "来自官方设置命令，具体控件随平台和模式变化。"];
  const file = scope === "file",
    kind = file ? id.split(":")[0] : scope;
  const k = file ? key.slice(4) : key;
  const missing = file ? fileGuiGaps : guiGaps;
  if (missing[kind]?.includes(k)) return ["gap", "未见入口", "在 v0.1.6649 中未找到直接编辑此项的原生控件。"];
  const detail = (file ? fileGuiPartial : guiPartial)[kind]?.[k];
  if (detail) return ["extra", "扩展取值", detail];
  if (file) {
    if (fileGuiKnown[kind]?.includes(k)) return ["native", "原生已有", "原生界面已有相应设置。"];
  } else if (guiControls[kind]?.[k])
    return ["native", "原生已有", "可在" + guiControls[kind][k] + "中修改，具体入口取决于平台和配置。"];
  return ["unknown", "未单独核实", "该字段未单独核实是否有原生编辑入口。"];
}

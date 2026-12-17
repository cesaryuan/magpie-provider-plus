// 各编辑器只声明允许的字段、读回方式和命令。命令构造器只存在于服务端。
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { Notice, configFile, cli, versionOf } from "./runtime.js";
import { names } from "./names.js";

const yesNo = [
  ["yes", "是"],
  ["no", "否"],
];
const onOff = [
  ["on", "开启"],
  ["off", "关闭"],
];
const suffix = [
  ["on", "模型 · 供应商"],
  ["own", "保留自定名称"],
  ["off", "仅模型名"],
  ["id", "使用模型 ID"],
  ["first", "供应商 · 模型"],
];
const tiers = [
  ["fast", "快速"],
  ["ultrafast", "超快速"],
];
const agents =
  "codex orca claude gemini grok qwen opencode pi dsh cursor copilot zed goose crush agy antigravity claude-desktop omp hermes cline kimi droid openclaw vscode qoder workbuddy aside".split(
    " ",
  );

/** 读取固定目录下的 JSON，首次安装时允许文件尚未建立。 */
async function read(name) {
  try {
    return JSON.parse((await readFile(join(dirname(configFile()), name), "utf8")).replace(/^\uFEFF/, ""));
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw new Notice("无法读取 " + name + "，请检查文件格式和权限。");
  }
}

/** 统一表单校验失败的提示。 */
function requireValue(ok, message) {
  if (!ok) throw new Notice(message);
}

/** 将用户的 k、m 记法换成 Magpie 存储的十进制整数。 */
function tokens(v) {
  const m = /^(\d+(?:\.\d+)?)(k|m)?$/i.exec(v);
  const n = m && Number(m[1]) * ({ k: 1000, m: 1000000 }[m[2]?.toLowerCase()] || 1);
  requireValue(Number.isSafeInteger(n) && n > 0, "请填写正整数或带 k、m 的长度，例如 200k。");
  return String(n);
}

/** 控制独立命令参数的格式，防止数据被当作 CLI 选项。 */
function literal(v) {
  requireValue(!v.startsWith("-") && !/[\r\n\0]/.test(v), "请填写单行内容，首字符不能是减号。");
  return v;
}

/** 允许逗号或换行分隔，保持顺序并去重。 */
function series(v) {
  return [
    ...new Set(
      v
        .split(/[,\n]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map(literal),
    ),
  ];
}

/** 每个目标只传输可见字段，写入函数不进入页面。 */
class Entry {
  /** 记录目标可用的各个设置。 */
  constructor(id, name = id) {
    this.id = id;
    this.name = name;
    this.values = {};
    this.fields = [];
    this.actions = new Map();
  }
  /** 字段校验和命令构造共用此服务端声明。 */
  add(section, key, label, code, help, kind, value, build, normalize = (v) => v, reset) {
    this.values[key] = String(value ?? "");
    this.fields.push({ section, key, label, code, help, kind, reset });
    this.actions.set(key, { build, normalize, kind });
  }
  /** 生成发送给浏览器的投影，避免各模型重复返回命令和私有配置。 */
  view() {
    const { id, name, fields, values } = this;
    return { id, name, fields, values, version: versionOf({ id, fields, values }) };
  }
  /** 所有参数检查成功后才允许调用 CLI。 */
  plan(changes) {
    const wanted = {},
      jobs = [];
    requireValue(changes && typeof changes === "object" && !Array.isArray(changes), "没有可保存的设置。");
    for (const [key, val] of Object.entries(changes)) {
      const a = this.actions.get(key);
      requireValue(
        a && typeof val === "string" && !val.includes("\0") && val.length <= 16000,
        "选项不存在或内容过长。",
      );
      const v = val.trim();
      if (Array.isArray(a.kind))
        requireValue(
          a.kind.some(([k]) => k === v),
          "选项值不在允许范围内。",
        );
      const value = a.normalize(v);
      jobs.push({ key, args: a.build(value) });
      wanted[key] = value;
    }
    return { jobs, wanted };
  }
}

/** 模型列表的全局命名策略。 */
function suffixOf(s) {
  return s.idNames ? "id" : s.providerFirst ? "first" : s.plainNames ? "off" : s.plainOwnNames ? "own" : "on";
}

/** 这些子命令独立于 settings list，保留各自的默认语义。 */
function general(s, p) {
  const e = new Entry("main", "全局");
  const runtime = "运行与订阅",
    models = "模型列表与上下文",
    auto = "自动路由组";
  e.add(
    runtime,
    "runs",
    "Claude Code 最大并发进程",
    "claude-code runs",
    "每个 Claude 订阅会话、测试或用量读取可能占一个进程。留空按内存自动决定。",
    "例如 4",
    s.claudeRunsMost || "",
    (v) => ["claude-code", "runs", v || "auto"],
    (v) => {
      requireValue(!v || /^[1-9]\d*$/.test(v), "进程数应为正整数，留空表示自动。");
      return v;
    },
    "",
  );
  e.add(
    runtime,
    "download",
    "缺少 Claude Code 时自动下载",
    "claude-code auto",
    "只控制由 Magpie 管理的 Claude Code。",
    onOff,
    s.claudeCodeNoDownload ? "off" : "on",
    (v) => ["claude-code", "auto", v],
  );
  e.add(
    runtime,
    "discovery",
    "自动发现订阅账号",
    "accounts discovery",
    "读取 Agent 已登录的账号。环境变量 MAGPIE_NO_ACCOUNTS 仍优先。",
    onOff,
    s.noAccountDiscovery ? "off" : "on",
    (v) => ["accounts", "discovery", v],
  );
  e.add(
    runtime,
    "searchCount",
    "搜索结果数",
    "search count",
    "留空使用 Magpie 默认值。",
    "默认",
    s.searchCount || "",
    (v) => ["search", "count", v || "default"],
    (v) => {
      requireValue(!v || (/^[1-9]\d*$/.test(v) && Number(v) <= 20), "搜索结果数应为 1 到 20。");
      return v;
    },
    "",
  );
  e.add(
    models,
    "suffix",
    "模型名称格式",
    "model suffix",
    "可在 Agent 分区单独覆盖。",
    suffix,
    suffixOf(s),
    (v) => ["model", "suffix", v],
  );
  e.add(
    models,
    "contextCap",
    "全局上下文上限",
    "model context-cap",
    "限制向 Agent 公布的上下文。留空关闭。",
    "例如 200k",
    s.contextCap || "",
    (v) => ["model", "context-cap", v || "off"],
    (v) => (v ? tokens(v) : ""),
    "",
  );
  e.add(
    models,
    "all",
    "上限覆盖手动指定的窗口",
    "model context-cap all",
    "选择否时保留单独指定的模型或供应商窗口。",
    yesNo,
    s.contextCapAll ? "yes" : "no",
    (v) => ["model", "context-cap", v === "yes" ? "all" : "own"],
  );
  e.add(
    models,
    "compact",
    "长对话压缩阈值",
    "model compact",
    "on 恢复上次阈值，off 使用完整窗口，window 使用模型默认窗口。也可输入 500k。",
    "on / off / window / 500k",
    s.fullContext ? (s.defaultWindow ? "window" : "off") : s.compactAt || "on",
    (v) => ["model", "compact", v],
    (v) => (v === "on" && s.compactAt ? String(s.compactAt) : ["on", "off", "window"].includes(v) ? v : tokens(v)),
  );
  e.add(
    auto,
    "autoGroup",
    "发现同名模型组",
    "group auto",
    "关闭会让自动组退出列表，相关 Agent 可能切换到单一供应商。",
    onOff,
    p.noAutoGroups ? "off" : "on",
    (v) => ["group", "auto", v],
  );
  e.add(
    auto,
    "one",
    "单个供应商也建组",
    "group auto one",
    "在第二个供应商加入前即可使用自动组。",
    onOff,
    p.autoGroupsOfOne ? "on" : "off",
    (v) => ["group", "auto", "one", v],
  );
  e.add(
    auto,
    "skip",
    "排除的供应商",
    "group auto skip",
    "每行一个供应商 ID，仅影响自动发现。清空后允许全部参与。",
    "lines",
    (p.autoGroupSkip || []).join("\n"),
    (v) => ["group", "auto", "skip", ...(v ? v.split("\n") : ["none"])],
    (v) => series(v).join("\n"),
    "",
  );
  const quota = "Codex 自动重置";
  e.add(
    quota,
    "lead",
    "到期前提前量",
    "quota auto-reset lead",
    "仅对已启用到期自动重置的账号生效。单位为分钟，3 到 1440，留空恢复默认。",
    "默认",
    s.codexResetLead || "",
    (v) => ["quota", "auto-reset", "lead", v || "default"],
    (v) => {
      requireValue(!v || (/^\d+$/.test(v) && Number(v) >= 3 && Number(v) <= 1440), "请填写 3 至 1440 分钟。");
      return v ? String(Number(v)) : "";
    },
    "",
  );
  e.add(
    quota,
    "days",
    "剩余有效天数范围",
    "quota auto-reset days",
    "仅对符合剩余天数范围的重置生效。0 表示该侧不限，留空恢复默认。",
    "例如 0-7",
    s.codexResetDaysLeast || s.codexResetDaysMost
      ? (s.codexResetDaysLeast || 0) + "-" + (s.codexResetDaysMost || 0)
      : "",
    (v) => ["quota", "auto-reset", "days", v || "default"],
    (v) => {
      if (!v || v === "0-0") return "";
      const [a, b] = v.split("-").map(Number);
      requireValue(
        /^\d+-\d+$/.test(v) && a <= 365 && b <= 365 && (!b || b >= a),
        "天数范围应为 0 到 365，例如 0-7。",
      );
      return a + "-" + b;
    },
    "",
  );
  e.add(
    quota,
    "wait",
    "等待周额度自然恢复",
    "quota auto-reset wait",
    "距周额度自然恢复不超过此时间时等待，避免使用重置。填 1 到 168 小时，留空关闭。",
    "关闭",
    s.codexResetWait || "",
    (v) => ["quota", "auto-reset", "wait", v || "off"],
    (v) => {
      requireValue(!v || (/^[1-9]\d*$/.test(v) && Number(v) <= 168), "请填写 1 至 168 小时。");
      return v;
    },
    "",
  );
  return e;
}

/** 将各模型的窗口映射稳定显示，便于比较保存结果。 */
function windowsOf(obj) {
  return Object.keys(obj)
    .sort()
    .map((k) => k + "=" + obj[k])
    .join("\n");
}

/** 解析单个 Agent 的窗口列表，避免同一项重复覆盖。 */
function windowList(v) {
  const out = Object.create(null);
  for (const line of v
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)) {
    const m = /^([^=\s]+)\s*=\s*(\S+)$/.exec(line);
    requireValue(m && !Object.hasOwn(out, m[1]), "每行填写一个不重复的 模型=窗口，例如 example/*=128k。");
    out[literal(m[1])] = tokens(m[2]);
  }
  return windowsOf(out);
}

/** Agent 列表包括常用内置 ID、已有设置的 ID 和来自右键菜单的目标。 */
function agentEntries(s, requested) {
  const ids = new Set([
    ...agents,
    ...["visible", "agentSuffix", "pickedModels", "agentContexts", "agentCompactPcts", "agentCompacts"].flatMap(
      (k) => Object.keys(s[k] || {}),
    ),
  ]);
  if (requested) ids.add(requested);
  return [...ids]
    .filter(
      (id) =>
        typeof id === "string" &&
        !/^(on|yes|true|own|mine|off|no|false|id|ids|first|help)$/i.test(id) &&
        /^[\w][\w.@:#-]{0,100}$/.test(id),
    )
    .map((id) => {
      const e = new Entry(id),
        base = id.split(/@wsl:|#/)[0],
        lower = id.toLowerCase();
      const vis = "模型可见范围",
        ctx = "名称与上下文";
      e.add(
        vis,
        "visible",
        "可见的供应商、路由组或分类",
        "visible",
        "每行一个 ID 或 family。清空将执行 visible all，同时清除该 Agent 的单项隐藏和仅选中限制。",
        "lines",
        (s.visible?.[lower] || []).join("\n"),
        (v) => ["visible", id, v ? v.split("\n").join(",") : "all"],
        (v) => {
          const a = series(v);
          requireValue(!a.some((x) => x.toLowerCase() === "all"), "若要恢复所有模型，请清空这个字段。");
          return a.join("\n");
        },
      );
      e.add(
        vis,
        "picked",
        "仅显示已勾选的模型",
        "visible --only-picked",
        "开启时保留当前可见模型，后续新增的模型需手动勾选。",
        yesNo,
        Object.hasOwn(s.pickedModels || {}, lower) ? "yes" : "no",
        (v) => ["visible", id, v === "yes" ? "--only-picked" : "--show-new"],
      );
      e.add(
        vis,
        "join",
        "跟随供应商新勾选的模型",
        "visible --provider-picks",
        "开启仅显示已勾选后生效。",
        yesNo,
        s.picksJoin?.includes(lower) ? "yes" : "no",
        (v) => ["visible", id, v === "yes" ? "--provider-picks" : "--no-provider-picks"],
      );
      e.add(
        ctx,
        "suffix",
        "模型名称格式",
        "model suffix",
        [base !== id ? "与主 Agent 共享。" : "", "可覆盖全局命名方式。"].join(""),
        [["every", "跟随全局"], ...suffix],
        s.agentSuffix?.[base] || "every",
        (v) => ["model", "suffix", id, v],
      );
      if (["codex", "claude", "grok", "qwen"].includes(id)) {
        e.add(
          ctx,
          "pct",
          "触发压缩的窗口百分比",
          "model compact-pct",
          "输入 1 到 99 的整数。留空恢复客户端默认。",
          "例如 75",
          s.agentCompactPcts?.[id] || "",
          (v) => ["model", "compact-pct", id, v || "default"],
          (v) => {
            requireValue(!v || /^[1-9]\d?$/.test(v), "压缩百分比应为 1 至 99。");
            return v;
          },
          "",
        );
        const c = s.agentCompacts?.[id];
        if (id !== "qwen")
          e.add(
            ctx,
            "threshold",
            "独立压缩阈值",
            "model compact",
            "every 跟随全局，off 使用完整窗口，window 使用默认窗口，或输入长度。",
            "例如 500k",
            c?.full ? (c.default ? "window" : "off") : c?.at || "every",
            (v) => ["model", "compact", id, v],
            (v) => (["every", "off", "window"].includes(v) ? v : tokens(v)),
            "every",
          );
      }
      e.add(
        ctx,
        "windows",
        "逐模型上下文",
        "model window",
        "每行一个，例如 example/*=128k 或 *=200k。清空取消全部独立窗口，重启对应 Agent 后生效。",
        "lines",
        windowsOf(s.agentContexts?.[base] || {}),
        (v) => ["model", "window", id, ...(v ? v.split("\n") : ["off"])],
        windowList,
        "",
      );
      return e;
    });
}

/** 仅列出已保存的组，避免把自动发现结果意外固定。 */
function groupEntries(p) {
  return (p.groups || [])
    .filter((g) => g.id && !g.hidden)
    .map((g) => {
      const e = new Entry(g.id, g.name || g.id);
      /** 组更新在提交时合并为一次 group set。 */
      function field(section, key, title, cliKey, help, kind, val, normalize) {
        e.add(section, key, title, cliKey, help, kind, val, (v) => [cliKey + "=" + v], normalize);
      }
      const route = "路由与等待",
        spec = "模型能力",
        classify = "意图分类";
      field(
        route,
        "family",
        "分组标签",
        "family",
        "可在 Agent 可见范围中按此标签筛选。",
        "例如 relay",
        g.family,
        literal,
      );
      field(
        route,
        "listed",
        "成员也单独列出",
        "listed",
        "选择否后，成员模型只通过路由组对外展示。",
        yesNo,
        g.unlists ? "no" : "yes",
      );
      field(
        route,
        "wait",
        "成员并发已满时排队",
        "wait-full",
        "选择否时继续尝试下一个有空位的成员。",
        yesNo,
        g.waitFull ? "yes" : "no",
      );
      field(
        route,
        "speed",
        "默认服务速度",
        "speed",
        "成员单独指定的速度优先，提速可能改变费用。",
        [["standard", "跟随客户端"], ...tiers],
        g.speed === "priority" ? "fast" : g.speed || "standard",
      );
      field(
        spec,
        "context",
        "上下文窗口",
        "context",
        "留空使用成员最大值，smallest 使用最小值。",
        "例如 200k",
        g.context === -1 ? "smallest" : g.context || "",
        (v) => (!v || v === "smallest" ? v : tokens(v)),
      );
      field(
        spec,
        "compact",
        "压缩阈值",
        "compact",
        "留空跟随成员和全局长对话设置。",
        "例如 160k",
        g.compact || "",
        (v) => (v ? tokens(v) : ""),
      );
      field(spec, "output", "最大输出", "output", "留空跟随成员。", "例如 16k", g.output || "", (v) =>
        v ? tokens(v) : "",
      );
      field(
        spec,
        "levels",
        "推理档位",
        "levels",
        "用逗号分隔。留空使用成员共同支持的档位。",
        "low,medium,high",
        (g.levels || []).join(","),
        (v) => series(v).join(","),
      );
      field(
        classify,
        "classifier",
        "分类器与备用模型",
        "classifier",
        "用逗号分隔 provider/model 或 group/id。",
        "例如 example/m1",
        [g.classifier, ...(g.classifierMore || [])].filter(Boolean).join(","),
        (v) => series(v).join(","),
      );
      field(
        classify,
        "effort",
        "推理强度来源",
        "effort",
        "自动模式需要指定分类器。",
        [
          ["agent", "由客户端指定"],
          ["auto", "由分类器选择"],
        ],
        g.effort || "agent",
      );
      field(
        classify,
        "sure",
        "意图置信度下限",
        "intent-sure",
        "范围 0 到 1。留空使用默认值 0.4。",
        "默认 0.4",
        g.intentSure,
        (v) => {
          requireValue(!v || (/^(?:0?\.\d+|[01](?:\.0+)?)$/.test(v) && Number(v) <= 1), "置信度应为 0 至 1。");
          return v ? String(Number(v)) : "";
        },
      );
      field(
        classify,
        "image",
        "向分类器发送缩略图",
        "classify-image",
        "会将首张图片缩小后发送到分类器供应商，请确认可向它提供图片。",
        yesNo,
        g.classifyImage ? "yes" : "no",
      );
      return e;
    });
}

/** 只使用所选模型和已保存的覆盖项，避免写入临时发现的模型。 */
function modelEntries(s, p) {
  const result = [];
  for (const vendor of p.providers || []) {
    const prefix = vendor.id + "/";
    const refs = new Set([
      ...(vendor.models || []).map((m) => prefix + m),
      ...Object.keys(vendor.contexts || {}).map((m) => prefix + m),
    ]);
    for (const k of [
      "modelNames",
      "modelWires",
      "modelImages",
      "modelAPIs",
      "modelEffortOverrides",
      "modelTiers",
      "modelOutputs",
    ])
      for (const ref of Object.keys(s[k] || {})) if (ref.startsWith(prefix)) refs.add(ref);
    if (vendor.chat || vendor.responses || vendor.gemini || vendor.anthropic) refs.add(prefix + "*");
    const apis = ["responses", "chat", "anthropic", "gemini"].filter((k) => vendor[k]);
    for (const id of refs) {
      const model = id.slice(prefix.length);
      if (!model || /[\r\n\0]/.test(id)) continue;
      const e = new Entry(id),
        wire = "名称与转发",
        spec = "模型能力覆盖";
      const wildcard = model === "*";
      if (wildcard) e.name = vendor.id + " · 所有模型";
      e.add(
        wire,
        "wire",
        "上游请求模型名",
        "model wire",
        wildcard ? "星号代表原始模型名。会影响该供应商的全部模型。" : "仅替换发给供应商的名称，留空取消。",
        "原始名称",
        s.modelWires?.[id],
        (v) => ["model", "wire", id, v || "--reset"],
        literal,
        "",
      );
      if (!wildcard) {
        e.add(
          wire,
          "name",
          "列表显示名",
          "model name",
          "留空恢复原名，客户端仍使用原始 ID。",
          "原始名称",
          s.modelNames?.[id],
          (v) => ["model", "name", id, v || "--reset"],
          literal,
          "",
        );
        if (apis.length > 1)
          e.add(
            wire,
            "api",
            "固定请求协议",
            "model api",
            "仅显示此供应商已配置的协议。",
            [["auto", "自动"], ...apis.map((a) => [a, a])],
            s.modelAPIs?.[id] || "auto",
            (v) => ["model", "api", id, v],
          );
        const tier = s.modelTiers?.[id];
        e.add(
          wire,
          "tier",
          "服务速度",
          "model tier",
          "仅部分上游支持快速模式，可能改变费用。",
          [["usual", "常规"], ...tiers],
          tier === "priority" ? "fast" : tier || "usual",
          (v) => ["model", "tier", id, v],
        );
      }
      for (const [key, label, val] of [
        ["context", "上下文窗口", vendor.contexts?.[model]],
        ["output", "最大输出", s.modelOutputs?.[id]],
      ])
        e.add(
          spec,
          key,
          label,
          "model " + key,
          "留空恢复供应商或模型目录的值。",
          "例如 128k",
          val || "",
          (v) => ["model", key, id, v || "--reset"],
          (v) => (v ? tokens(v) : ""),
          "",
        );
      if (!wildcard) {
        const img = s.modelImages?.[id];
        e.add(
          spec,
          "vision",
          "图片输入能力",
          "model spec --vision",
          "覆盖对外声明的能力。",
          [["auto", "跟随模型目录"], ...onOff],
          img === undefined ? "auto" : img ? "on" : "off",
          (v) => ["model", "spec", id, "--vision", v],
        );
        e.add(
          spec,
          "levels",
          "覆盖推理档位",
          "model spec --reasoning-override",
          "逗号分隔，清空恢复目录声明。",
          "low,medium,high",
          (s.modelEffortOverrides?.[id] || []).join(","),
          (v) => ["model", "spec", id, "--reasoning-override", v || "auto"],
          (v) => series(v).join(","),
          "",
        );
      }
      result.push(e);
    }
  }
  return result;
}

/** 保留官方 CLI 返回的实际类型和可选值。 */
function show(row, value) {
  if (value == null) return "";
  if (row.type === "on|off") return value ? "on" : "off";
  if (row.type === "JSON") return JSON.stringify(value, null, 2);
  if (row.type === "list") return value.join("\n");
  return String(value);
}

/** 按内置目录的非敏感字段白名单处理 CLI 输出，新字段先不转发给页面。 */
async function catalog() {
  const e = new Entry("catalog", "原生设置目录");
  let rows;
  try {
    rows = JSON.parse(await cli(["settings", "list", "--json"]));
  } catch {
    throw new Notice("无法读取设置目录，请确认当前版本支持 magpie settings list --json。");
  }
  for (const r of rows) {
    const k = r.key;
    if (!Object.hasOwn(names, k)) continue;
    const [section, label] = names[k],
      reset = show(r, r.default);
    const kind =
      r.choices?.map((v) => [v, v || "默认"]) ||
      (r.type === "on|off"
        ? onOff
        : ["JSON", "list"].includes(r.type)
          ? "lines"
          : r.type === "number"
            ? "整数"
            : "");
    if (r.choices && !kind.some(([v]) => v === show(r, r.value)))
      kind.push([show(r, r.value), show(r, r.value) || "默认"]);
    if (r.choices && !kind.some(([v]) => v === reset)) kind.unshift([reset, reset || "默认"]);
    const help =
      r.type === "list"
        ? "每行一项。"
        : r.type === "JSON"
          ? "按 JSON 格式填写。"
          : r.type === "number"
            ? "填写整数。"
            : "";
    const fmt = (v) => {
      if (v === reset) return v;
      if (r.type === "number")
        requireValue(/^-?\d+$/.test(v) && Number.isSafeInteger(Number(v)), label + "需要整数。");
      if (r.type === "JSON") {
        try {
          return JSON.stringify(JSON.parse(v), null, 2);
        } catch {
          throw new Notice(label + "的 JSON 格式不正确。");
        }
      }
      if (r.type === "list")
        return v
          .split("\n")
          .map((a) => a.trim())
          .filter(Boolean)
          .join("\n");
      return literal(v);
    };
    e.add(
      section,
      k,
      label,
      k,
      help + "默认值为 " + (reset || "空") + "。",
      kind,
      show(r, r.value),
      (v) =>
        v === reset
          ? ["settings", "reset", k]
          : ["settings", "set", k, r.type === "list" ? JSON.stringify(v ? v.split("\n") : []) : v],
      fmt,
      reset,
    );
  }
  return [e];
}

/** 资源库只投影开关、超时和名称，绝不将 MCP 的命令、令牌或指令内容交给页面。 */
async function libraryEntries() {
  const lib = await read("library.json"),
    main = new Entry("library", "共享指令与路由");
  const summary = "共享指令",
    route = "工具与技能路由";
  main.add(
    summary,
    "memory",
    "附加记忆摘要",
    "instructions memory",
    "将摘要写入已启用共享指令的客户端。",
    onOff,
    lib.instructions?.noMemory ? "off" : "on",
    (v) => ["library", "instructions", "memory", v],
  );
  const why = /each memory's why:\s*(on|off)/.exec(await cli(["library", "instructions", "memory", "why"]));
  if (why)
    main.add(summary, "why", "摘要包含记忆原因", "memory why", "会重新发布记忆摘要。", onOff, why[1], (v) => [
      "library",
      "instructions",
      "memory",
      "why",
      v,
    ]);
  main.add(
    route,
    "hub",
    "合并 MCP 服务入口",
    "mcp router",
    "通过 Magpie 统一提供资源库的 MCP 服务。仍可单独为服务选择直连。",
    onOff,
    lib.mcpHub ? "on" : "off",
    (v) => ["library", "mcp", "router", v],
  );
  main.add(
    route,
    "skills",
    "统一技能路由",
    "skill router",
    "通过单一技能入口按需读取技能。",
    onOff,
    lib.skillRouter ? "on" : "off",
    (v) => ["library", "skill", "router", v],
  );
  main.add(
    route,
    "routerName",
    "技能路由入口名",
    "skill router-name",
    "小写字母、数字和连字符。清空恢复 magpie-skills。",
    "magpie-skills",
    lib.skillRouterName,
    (v) => ["library", "skill", "router-name", v || "--default"],
    (v) => {
      requireValue(!v || /^[a-z0-9][a-z0-9-]*$/.test(v), "请输入有效的技能入口名。");
      return v === "magpie-skills" ? "" : v;
    },
    "",
  );
  const entries = [main];
  for (const m of lib.mcp || []) {
    if (!m?.name || m.name.startsWith("-") || m.plugin || m.bundle || m.bridge) continue;
    const e = new Entry("mcp:" + m.name, "MCP · " + m.name);
    const section = "服务等待时间";
    for (const [k, label, value] of [
      ["timeout", "启动超时", m.startupTimeout],
      ["call-timeout", "工具调用超时", m.callTimeout],
      ["idle", "空闲保留时间", m.keepAlive ? "never" : m.idleTimeout],
    ])
      e.add(
        section,
        k,
        label,
        k,
        "以秒为单位，0 使用默认值，最高 86400。" + (k === "idle" ? "填 never 保持常驻。" : ""),
        "0",
        value || 0,
        (v) => ["library", "mcp", "set", m.name, k + "=" + v],
        (v) => {
          if (k === "idle" && v === "never") return v;
          requireValue(/^\d+$/.test(v) && Number(v) <= 86400, "超时须在 0 至 86400 秒之间。");
          return String(Number(v));
        },
        "0",
      );
    e.add(
      "服务路由",
      "hub",
      "路由方式",
      "mcp router",
      "合并入口启用时，直连模式保留各客户端的独立服务。",
      [
        ["shared", "通过 Magpie 共享"],
        ["direct", "独立直连"],
      ],
      m.hub === "direct" ? "direct" : "shared",
      (v) => ["library", "mcp", "router", m.name, v],
    );
    entries.push(e);
  }
  return entries;
}

/** 不同分区按需加载，供应商内嵌面板不会查询其他数据。 */
async function entries(scope, id) {
  if (scope === "catalog") return catalog();
  if (scope === "library") return libraryEntries();
  const s = await read("settings.json");
  if (scope === "agent") return agentEntries(s, id);
  const p = await read("providers.json");
  if (scope === "general") return [general(s, p)];
  if (scope === "group") return groupEntries(p);
  if (scope === "model") return modelEntries(s, p);
  throw new Notice("未知分区。");
}

/** 模型很多时，仅传输一份控件定义和当前选项，列表保留目标名称。 */
export async function advancedList(scope, id) {
  const all = await entries(scope, id);
  const current = id ? all.find((e) => e.id === id) : all[0];
  return { list: all.map((e) => (e === current ? e.view() : { id: e.id, name: e.name })) };
}

/** 检查当前目标后再逐条保存，组字段和模型规格支持合并写入。 */
export async function advancedSave({ scope, id, version, changes }) {
  const current = (await entries(scope, id)).find((e) => e.id === id);
  requireValue(current && current.view().version === version, "当前设置已变动，请刷新后重新编辑。");
  const { jobs, wanted } = current.plan(changes);
  requireValue(jobs.length, "没有可保存的设置。");
  if (scope === "agent" && wanted.visible === "" && wanted.picked === "yes")
    throw new Notice("请先清空可见范围并保存，再单独开启仅显示已勾选。");
  if (scope === "group")
    jobs.splice(0, jobs.length, { key: "路由组", args: ["group", "set", id, ...jobs.flatMap((j) => j.args)] });
  if (scope === "model" && !id.endsWith("/*")) {
    const spec = jobs.filter((j) => ["context", "output", "vision", "levels"].includes(j.key));
    if (spec.length > 1) {
      for (const j of spec) jobs.splice(jobs.indexOf(j), 1);
      jobs.unshift({
        key: "模型能力",
        args: [
          "model",
          "spec",
          id,
          ...spec.flatMap((j) =>
            j.args[1] === "spec" ? j.args.slice(3) : ["--" + j.key, wanted[j.key] || "auto"],
          ),
        ],
      });
    }
  }
  let error = "";
  for (const job of jobs) {
    try {
      await cli(job.args);
    } catch {
      error = "Magpie 未完成 " + job.key + "，请检查取值和适用条件。已重新读取配置。";
      break;
    }
  }
  const data = await advancedList(scope, id),
    values = data.list.find((x) => x.id === id)?.values;
  const pending = Object.keys(wanted).filter((k) => values?.[k] !== wanted[k]);
  if (!error && pending.length) error = "读回值与输入不同，请核对 " + pending.join("、");
  return { ...data, error };
}

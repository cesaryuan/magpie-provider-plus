import { readFile } from "node:fs/promises";
import { configFile, versionOf, Notice, cli } from "./runtime.js";
import { fileSave } from "./file-mode.js";
import { advancedSave } from "./advanced.js";

const fields = {
  codex: "codex",
  tools: "additional-tools",
  patience: "patience",
  family: "family",
  website: "website",
  keysUrl: "keys",
  prompt: "prompt",
  ua: "user-agent",
  stream: "stream",
  errors: "errors",
  compaction: "compaction",
};
const commands = {
  rules: "auto-include",
  refresh: "refresh-every",
  quota: "quota-rest",
  cap: "rest-cap",
  limit: "limit-rest-cap",
  first: "first-token",
  retry: "retry-in-place",
  listed: "listed",
};

/** 只显示与本页有关的设置，订阅记录通常没有协议地址。 */
function project(p) {
  const remote = p.preset === "remote-magpie";
  const antigravity = p.id === "antigravity";
  if (!(p.chat || p.responses || p.anthropic || p.gemini || remote || antigravity)) return;
  const values = {};
  if (antigravity) {
    values.prompt = p.promptAsWritten ? "as-written" : "default";
  } else {
    if (p.responses || remote) {
      values.codex = p.codexAsSent ? "as-sent" : "default";
      values.tools = p.additionalToolsOff ? "off" : p.additionalTools ? "on" : "default";
    }
    values.ua = p.magpieUserAgent ? "magpie" : "agent";
    values.stream = p.streamOff ? "off" : "on";
    values.errors = p.passErrors ? "pass" : "magpie";
    if (p.responses || remote) values.compaction = p.nativeCompaction ? "native" : "magpie";
    values.limit = p.limitRestCap ? p.limitRestCap + "m" : "default";
    values.first = p.firstToken ? String(p.firstToken) : "off";
    values.retry = p.retryInPlaceOff ? "no" : "yes";
    values.listed = p.unlisted ? "no" : "yes";
    values.patience = p.patience < 0 ? "off" : p.patience ? p.patience + "s" : "default";
    values.quota = p.quotaResetAt || (p.quotaRest ? p.quotaRest + "m" : "default");
    values.cap = p.restCap < 0 ? "off" : p.restCap ? p.restCap + "m" : "default";
    values.refresh = p.refreshEvery || "";
    values.rules = (p.autoInclude || []).join("\n");
    values.family = p.family || "";
    values.website = p.website || "";
    values.keysUrl = p.keysUrl || "";
  }
  // 列表只需要协议名称，地址可能带有私有参数。
  const protocols = [
    p.chat && "Chat",
    p.responses && "Responses",
    p.anthropic && "Anthropic",
    p.gemini && "Gemini",
    remote && "Remote Magpie",
    antigravity && "Antigravity",
  ].filter(Boolean);
  return { id: p.id, name: p.name || p.id, protocols, remote, listOff: !!p.listOff, values };
}

/** 获取可编辑供应商，并为每条记录生成并发检查标识。 */
export async function providers() {
  const file = configFile();
  let raw;
  try {
    raw = JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, "")).providers;
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw new Notice("无法读取 providers.json，请检查配置格式和文件权限。");
  }
  if (!Array.isArray(raw)) throw new Notice("供应商配置格式不正确。");
  const list = raw.map(project).filter(Boolean);
  for (const item of list) item.version = versionOf(item);
  return list;
}

/** 把时间统一为 CLI 支持的格式，防止小数分钟被静默截断。 */
function duration(v, min, max, unit) {
  const m = /^(\d+)([smhd])$/i.exec(v);
  if (m) {
    const seconds = Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2].toLowerCase()];
    if (Number.isSafeInteger(seconds) && seconds >= min && seconds <= max && !(seconds % unit))
      return seconds / unit + (unit === 1 ? "s" : "m");
  }
  throw new Notice(
    min === 1
      ? "等待时间应为 1 到 240 秒，例如 90s。"
      : min === 600
        ? "刷新周期至少为 10 分钟，例如 10m 或 6h。"
        : "休眠时间应为 1 分钟到 8 天，例如 30m 或 6h。",
  );
}

/** 验证固定字段和枚举，永远不接受用户提供的命令名。 */
function normalize(key, value) {
  if (typeof value !== "string" || value.length > 6000 || value.includes("\0"))
    throw new Notice("字段过长或类型不正确。");
  const v = value.trim();
  switch (key) {
    case "ua":
      if (["agent", "magpie"].includes(v)) return v;
      break;
    case "stream":
      if (["on", "off"].includes(v)) return v;
      break;
    case "errors":
      if (["pass", "magpie"].includes(v)) return v;
      break;
    case "compaction":
      if (["magpie", "native"].includes(v)) return v;
      break;
    case "first":
      if (!v || v === "off") return "off";
      if (/^\d+$/.test(v) && Number(v) > 0 && Number(v) <= 600) return String(Number(v));
      throw new Notice("首个令牌等待时间应为 1 至 600 秒，或填 off。");
    case "listed":
    case "retry":
      if (["yes", "no"].includes(v)) return v;
      break;
    case "limit":
      return v === "default" ? v : duration(v, 60, 691200, 60);
    case "codex":
      if (["as-sent", "default"].includes(v)) return v;
      break;
    case "prompt":
      if (["as-written", "default"].includes(v)) return v;
      break;
    case "tools":
      if (["default", "on", "off"].includes(v)) return v;
      break;
    case "patience":
      return ["default", "off"].includes(v) ? v : duration(v, 1, 240, 1);
    case "quota":
      if (v === "default" || /^(?:[01]?\d|2[0-3]):[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/i.test(v)) return v;
      if (v.includes(":")) throw new Notice("请使用 08:00 或 00:00+08:00 这样的恢复时刻。");
      return duration(v, 60, 691200, 60);
    case "cap":
      return ["default", "off"].includes(v) ? v : duration(v, 60, 691200, 60);
    case "refresh":
      return v === "off" ? v : duration(v, 600, 9e9, 60);
    case "rules": {
      const rules = [
        ...new Set(
          v
            .split(/\r?\n/)
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
      if (rules.some((x) => x.startsWith("-") || !(x.includes("*") || /^re:.+/.test(x))))
        throw new Notice("每行填写一条含 * 的规则或以 re: 开头的正则表达式。");
      return rules.join("\n");
    }
    case "family":
      if (!/[\r\n]/.test(v) && v.length <= 128) return v;
      break;
    case "website":
    case "keysUrl": {
      if (!v) return "";
      const link = URL.canParse(v) && new URL(v);
      if (!link || !["https:", "http:"].includes(link.protocol) || link.username || link.password || /\s/.test(v))
        throw new Notice("请输入不带登录信息的 HTTP 或 HTTPS 页面地址。");
      return v.replace(/\/+$/, "");
    }
  }
  throw new Notice("不支持的设置值。");
}

/** 先检查全部更改，再按 CLI 的写入单位分组，自动选模放在最后。 */
function plan(p, changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) throw new Notice("没有可用的改动。");
  const pairs = [],
    jobs = [],
    wanted = {};
  for (const [k, v] of Object.entries(changes)) {
    if (!Object.hasOwn(p.values, k)) throw new Notice("此供应商不支持该选项。");
    wanted[k] = normalize(k, v);
    if (Object.hasOwn(fields, k)) pairs.push(fields[k] + "=" + wanted[k]);
  }
  if (pairs.length) jobs.push(["set", p.id, ...pairs]);
  for (const k of ["quota", "cap", "limit", "first", "retry", "listed", "refresh", "rules"]) {
    if (!Object.hasOwn(wanted, k)) continue;
    const v = wanted[k];
    jobs.push([commands[k], p.id, ...(k === "rules" ? (v ? v.split("\n") : ["none"]) : [v])]);
  }
  return { jobs, wanted };
}

/** 使用官方 CLI 逐项写入，失败后返回已经落盘的值，保留未完成的编辑。 */
async function update({ id, version, changes }) {
  const p = (await providers()).find((item) => item.id === id);
  if (!p || p.version !== version) throw new Notice("供应商已被其他窗口修改，请刷新后再保存。");
  const { jobs, wanted } = plan(p, changes);
  for (const args of jobs) {
    try {
      await cli(["provider", ...args]);
    } catch {
      return {
        list: await providers(),
        error: "命令 " + args[0] + " 未完成。请检查输入值，已写入的设置已重新读取。",
      };
    }
  }
  const list = await providers();
  const current = list.find((item) => item.id === id);
  const pending = Object.keys(wanted).filter((k) => current?.values[k] !== wanted[k]);
  return { list, error: pending.length ? "部分设置未能保留，请检查 " + pending.join("、") : "" };
}

let queue = Promise.resolve();
/** 同一宿主内串行执行，防止面板和独立页面交叉覆盖。 */
export function save(input) {
  const next = queue.then(() =>
    input.scope === "file"
      ? fileSave(input)
      : input.scope && input.scope !== "provider"
        ? advancedSave(input)
        : update(input),
  );
  queue = next.catch(() => {});
  return next;
}

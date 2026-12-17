// 服务页接收宿主的主题与供应商选择，按本地草稿和上次读取结果的差异提交。
"use strict";
const nonce = document.currentScript.nonce;
const params = new URLSearchParams(location.hash.slice(1));
const panel = params.get("panel") === "1";
/** 按固定 ID 查找控件。 */
const el = (id) => document.getElementById(id);
const form = el("form"),
  objects = el("objects"),
  inputs = el("inputs");
let list = [],
  current,
  busy = false,
  requested = params.get("id"),
  confirmed;
let original = {},
  scope = panel ? "provider" : params.get("scope") || "general",
  queued = null;
const directories = {
  provider: "供应商",
  agent: "Agent",
  model: "模型",
  group: "路由组",
  library: "资源库",
  file: "配置对象",
};
const sections = [
  [
    "请求格式",
    [
      [
        "codex",
        "原样转发 Codex 请求",
        "codex=as-sent",
        "保留 Responses Lite 工具、推理上下文和请求头。仅在上游支持该格式时开启。",
        "as-sent",
      ],
      [
        "tools",
        "动态加载的工具",
        "additional-tools",
        "控制工具搜索结果在转为 Responses 时的位置。原生 Codex 转发通常保持默认。",
        [
          ["default", "跟随 Magpie"],
          ["on", "保留在加载位置"],
          ["off", "合并到顶层 tools"],
        ],
      ],
      [
        "ua",
        "User-Agent 来源",
        "user-agent",
        "决定上游看到的客户端标识。",
        [
          ["agent", "保留客户端"],
          ["magpie", "使用 Magpie"],
        ],
      ],
      [
        "stream",
        "流式请求",
        "stream",
        "关闭后由 Magpie 收到完整回复再向客户端流式返回。",
        [
          ["on", "流式"],
          ["off", "等待完整回复"],
        ],
      ],
      [
        "errors",
        "上游错误处理",
        "errors",
        "原样转发时不再重试或切换备用供应商。",
        [
          ["magpie", "由 Magpie 处理"],
          ["pass", "原样转发"],
        ],
      ],
      [
        "compaction",
        "对话压缩方式",
        "compaction",
        "原生压缩需要上游支持，压缩后可能需要使用同一供应商和账号。",
        [
          ["magpie", "Magpie 摘要"],
          ["native", "原生压缩"],
        ],
      ],
      [
        "prompt",
        "保留系统提示词",
        "prompt=as-written",
        "仅适用于旧版 Antigravity 内置订阅。社区插件自行决定如何处理。",
        "as-written",
      ],
    ],
  ],
  [
    "模型列表",
    [
      [
        "listed",
        "在客户端列表中显示",
        "listed",
        "选择否后只通过路由组提供模型。",
        [
          ["yes", "显示"],
          ["no", "仅路由组"],
        ],
      ],
      [
        "refresh",
        "自动刷新",
        "refresh-every",
        "最短 10 分钟。设为 off 后仅手动刷新。可输入 30m、6h 或 1d。",
        "refresh",
      ],
      [
        "rules",
        "自动勾选模型",
        "auto-include",
        "每行一个通配符或 re: 正则，匹配供应商内的模型 ID。立即添加匹配项，清空规则会保留已选模型。",
        "rules",
      ],
    ],
  ],
  [
    "等待与恢复",
    [
      ["first", "首个令牌等待时间", "first-token", "以秒为单位，1 至 600 秒。填 off 取消独立限制。", "例如 45"],
      [
        "retry",
        "最后一个账号继续重试",
        "retry-in-place",
        "关闭后仅剩的账号或密钥遇到繁忙等异常时直接返回错误。",
        [
          ["yes", "继续重试"],
          ["no", "立即返回"],
        ],
      ],
      [
        "limit",
        "明确限流后的等待上限",
        "limit-rest-cap",
        "包括上游指定的恢复时间。留在默认值时信任上游的恢复时间。",
        "limit",
      ],
      [
        "patience",
        "繁忙时额外等待",
        "patience",
        "仅直接请求此供应商时生效。常规重试后再等待 1–240 秒，路由组使用自己的设置。",
        "patience",
      ],
      [
        "quota",
        "额度耗尽后恢复",
        "quota-rest",
        "上游未指定恢复时间时生效。可填 30m、6h、08:00，或带时区的 00:00+08:00。",
        "quota",
      ],
      [
        "cap",
        "连续失败的退避上限",
        "rest-cap",
        "可填 1 分钟到 8 天。关闭普通失败退避后，明确限流或额度耗尽仍会暂停。",
        "cap",
      ],
    ],
  ],
  [
    "供应商信息",
    [
      ["family", "模型分类标签", "family", "供模型可见性规则使用。", "例如 relay"],
      ["website", "供应商网站", "website", "填写公开页面地址。", "https://example.com"],
      ["keysUrl", "密钥管理页面", "keys", "仅填写管理页面的网址，请勿填写密钥。", "https://example.com/keys"],
    ],
  ],
];
const presets = {
  patience: [
    ["default", "默认 · 60 秒"],
    ["off", "不额外等待"],
    ["30s", "30 秒"],
    ["120s", "2 分钟"],
    ["240s", "4 分钟"],
  ],
  quota: [
    ["default", "默认 · 15 分钟"],
    ["30m", "30 分钟"],
    ["360m", "6 小时"],
    ["00:00+08:00", "北京时间 00:00"],
  ],
  limit: [
    ["default", "跟随上游"],
    ["30m", "30 分钟"],
    ["120m", "2 小时"],
    ["1440m", "1 天"],
  ],
  cap: [
    ["default", "默认 · 失败 10 分 / 限流 30 分"],
    ["off", "关闭普通失败退避"],
    ["5m", "5 分钟"],
    ["60m", "1 小时"],
  ],
  refresh: [
    ["off", "仅手动刷新"],
    ["10m", "10 分钟"],
    ["30m", "30 分钟"],
    ["60m", "1 小时"],
    ["360m", "6 小时"],
    ["1440m", "1 天"],
  ],
};

/** 创建文本节点，供应商名称与用户输入始终按文本显示。 */
function tag(name, text, cls) {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

/** 读取控件真正代表的 CLI 值。 */
function value(k) {
  const x = el(k);
  if (x.type === "checkbox") return x.checked ? x.value : "default";
  if (x.tagName === "SELECT" && x.value === "custom") return el(k + "Text").value.trim();
  return x.value.trim();
}

/** 仅比较当前界面支持的字段。 */
function diff() {
  const changes = {};
  for (const k of Object.keys(original)) {
    const v = value(k);
    if (v !== original[k].trim()) changes[k] = v;
  }
  return changes;
}

/** 统一显示保存结果、错误或待提交计数。 */
function status(s, kind = "") {
  el("status").textContent = s;
  el("status").dataset.kind = kind;
}

/** 同步未保存标记与可用操作。 */
function update(announce = true) {
  const changes = diff(),
    n = Object.keys(changes).length;
  if (announce) el("conflict").hidden = true;
  for (const k of Object.keys(original))
    el(k).closest(".row").classList.toggle("changed", Object.hasOwn(changes, k));
  el("save").disabled = el("undo").disabled = !n || busy;
  for (const b of el("tabs").children) b.disabled = busy;
  inputs.disabled =
    objects.disabled =
    el("back").disabled =
    el("reload").disabled =
    el("panelReload").disabled =
      busy;
  if (announce) status(n ? n + " 项改动尚未保存" : panel ? "请单独保存此处的改动" : "已与本机配置同步");
  el("brief").textContent = n ? n + " 项待保存" : current?.values.codex === "as-sent" ? "Codex 原样转发已开" : "";
}

/** 短选项沿用 Magpie 分段控件，保留下拉框作为唯一的值来源和窄屏入口。 */
function segments(select, title, hint) {
  const group = tag("div", "", "segs");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", title);
  if (hint) group.setAttribute("aria-describedby", hint);
  for (const option of select.options) {
    const button = tag("button", option.text);
    button.type = "button";
    if (option.title) {
      button.title = option.title;
      button.setAttribute("aria-description", option.title);
    }
    button.onclick = () => {
      select.value = option.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
    group.append(button);
  }
  /** 筛选、恢复默认值和重绘时同步当前选项。 */
  function refresh() {
    group.hidden = select.hidden;
    for (const [i, button] of [...group.children].entries())
      button.setAttribute("aria-pressed", String(i === select.selectedIndex));
  }
  select.classList.add("segSource");
  select.after(group);
  select.addEventListener("change", refresh);
  refresh();
  return refresh;
}

/** 渲染一个有标签、说明和可访问名称的设置控件。 */
function row([key, title, code, help, kind], v) {
  const wrap = tag("div", "", "row"),
    copy = tag("div", "", "copy");
  const label = tag("label", title),
    description = tag("div", help, "help"),
    control = tag("div", "", "control");
  label.htmlFor = key;
  description.id = key + "Hint";
  const [support, caption, detail] = guiCoverage(scope, current.id, key);
  wrap.dataset.support = support;
  label.title = [code, detail].filter(Boolean).join("\n");
  wrap.dataset.search = [title, code, help, caption, detail].join(" ").toLowerCase();
  if (support !== "catalog") {
    const mark = tag("span", caption, "support");
    mark.title = detail;
    description.prepend(mark);
    if (support === "extra") description.append(" " + detail);
  }
  if (code && code !== title) description.prepend(tag("code", code));
  copy.append(control, description);
  wrap.append(label, copy);
  let x;
  if (kind === "as-sent" || kind === "as-written") {
    wrap.classList.add("switch");
    x = tag("input");
    x.type = "checkbox";
    x.setAttribute("role", "switch");
    x.value = kind;
    x.checked = v === kind;
    control.append(x);
  } else if (Array.isArray(kind) || (scope === "provider" && presets[key])) {
    x = tag("select");
    control.append(x);
    if (key === "refresh" && !v) {
      const opt = new Option(current.remote ? "自动 · 每 10 分钟" : "跟随 Magpie", "");
      x.add(opt);
      description.append(" 设定后 CLI 仅支持指定周期或关闭。");
    }
    for (const [val, text] of Array.isArray(kind) ? kind : presets[key]) x.add(new Option(text, val));
    if (!Array.isArray(kind) && presets[key]) {
      const extra = tag("input");
      extra.id = key + "Text";
      extra.setAttribute("aria-label", title + "自定义值");
      extra.placeholder = { refresh: "例如 2h", cap: "例如 45m", patience: "例如 90s", quota: "例如 00:00+08:00" }[
        key
      ];
      const custom = !Array.from(x.options).some((opt) => opt.value === v);
      extra.hidden = !custom;
      extra.value = custom ? v : "";
      x.add(new Option("自定义…", "custom"));
      x.value = custom ? "custom" : v;
      // 自定义值由服务校验，空输入也须可触发错误提示。
      x.onchange = () => {
        extra.hidden = x.value !== "custom";
        if (!extra.hidden) extra.focus();
      };
      control.append(extra);
    } else {
      x.value = v;
      if (kind.length <= 4 && kind.every(([, text]) => text.length < 16)) segments(x, title, description.id);
    }
  } else {
    x = tag(kind === "rules" || kind === "lines" ? "textarea" : "input");
    x.placeholder = kind === "rules" ? "auto/gpt-*\ngroup/gpt-*" : kind === "lines" ? "" : kind;
    x.value = v;
    x.spellcheck = false;
    control.append(x);
  }
  x.id = key;
  x.setAttribute("aria-describedby", description.id);
  return wrap;
}

/** 文件模式的凭据仅保存在当前页面内存中。 */
let ticket = "",
  expires = 0,
  timer;
/** 在页面上生成或验证本机验证码。 */
async function gate(action) {
  try {
    const data = await call("unlock", { action, code: el("pin").value.trim(), ticket });
    if (action === "issue") {
      el("gateInfo").textContent =
        "运行 magpie data 查看数据目录，打开其中的 " + data.file + "，将文件内容填入此处。";
      el("pin").focus();
    } else if (action === "verify") {
      ticket = data.ticket;
      expires = data.until;
      el("pin").value = "";
      el("gate").hidden = true;
      clearTimeout(timer);
      timer = setTimeout(
        () => {
          if (scope === "file") closeFile();
        },
        Math.max(0, expires - Date.now()),
      );
      await sync(false, "file", "");
    }
  } catch (err) {
    el("gateInfo").textContent = err.message;
  }
}

/** 锁定或离开文件模式时同步清除列表和编辑器，避免在下一页加载失败时泄漏旧内容。 */
function clearFileView() {
  inputs.replaceChildren();
  objects.replaceChildren();
  el("objectName").textContent = el("objectId").textContent = el("findObject").value = "";
  list = [];
  current = null;
  original = {};
  el("directory").hidden = el("objectHead").hidden = true;
  el("fold").hidden = el("toolsBar").hidden = el("lock").hidden = true;
  el("conflict").hidden = true;
}

/** 锁定时丢弃文件视图的缓存，切回常规页面。 */
function closeFile() {
  void gate("lock");
  ticket = "";
  clearTimeout(timer);
  el("gate").hidden = true;
  el("pin").value = "";
  if (scope === "file") {
    clearFileView();
    if (busy) queued = { scope: "general", id: "" };
    else sync(false, "general", "");
  }
}

/** 显示临时码输入框，保持当前分区不变。 */
function showGate() {
  el("gate").hidden = false;
  el("gateInfo").textContent = "";
  el("gate").scrollIntoView({ block: "nearest" });
}

/** 显示当前分区的说明，长目录可按类别浏览。 */
function toolbar() {
  for (const b of el("tabs").children) b.setAttribute("aria-pressed", String(b.dataset.scope === scope));
  el("lock").hidden = scope !== "file";
  document.body.classList.toggle("raw", scope === "file");
  el("intro").textContent = {
    library: current
      ? "保存可能同步更新客户端文件。"
      : "选择自定义 MCP 服务后，切换到「仅扩展取值」可设置空闲秒数。",
    file: current
      ? "直接写入文件，空值移除字段，列表和映射使用 JSON。"
      : "选择要编辑的配置对象。文件模式会直接写入本机配置文件。",
    general: "",
    provider: current ? "" : "选择供应商以编辑高级设置。可用选项取决于它支持的协议。",
    agent: current ? "" : "选择 Agent 以覆盖全局规则，也可从 Magpie 的 Agent 右键菜单进入。",
    group: current ? "" : "这里只列出已保存的路由组。自动发现规则在「全局」中设置。",
    model: current && !current.id.endsWith("/*") ? "" : "修改「所有模型」会影响该供应商下所有模型的默认值。",
    catalog: "这里集中显示原生设置命令中的选项，均不计入补充设置。点击「默认」后保存即可恢复默认值。",
  }[scope];
  el("intro").hidden = !el("intro").textContent;
  el("grouping").hidden = scope !== "catalog" && scope !== "file";
  el("coverage").hidden = scope === "catalog";
  refreshCoverage();
  el("modeTip").hidden = scope === "catalog";
}

/** 按名称、ID 或协议筛选目标，不改变设置页的搜索条件。 */
function filterObjects() {
  const query = el("findObject").value.trim().toLowerCase();
  let count = 0;
  for (const button of objects.children) {
    button.hidden = !button.dataset.search.includes(query);
    if (!button.hidden) count++;
  }
  el("objectCount").textContent = count + " / " + list.length;
  objects.hidden = !count;
  el("noObject").hidden = !!count;
}

/** 普通入口先展示列表，右键入口直接显示详情，内嵌面板只编辑宿主指定的供应商。 */
function drawDirectory() {
  const title = directories[scope];
  const showList = !panel && !!title && !current && list.length > 0;
  el("directory").hidden = !showList;
  el("objectHead").hidden = panel || !title || !current;
  objects.replaceChildren();
  if (panel || !title) return;
  if (current) {
    el("back").textContent = "‹ " + title;
    el("back").setAttribute("aria-label", "返回" + title + "列表");
    el("objectName").textContent = current.name;
    el("objectId").textContent = current.name === current.id ? "" : current.id;
    return;
  }
  if (!showList) return;
  const find = el("findObject");
  find.placeholder = "搜索" + title + (scope === "provider" ? "名称、ID 或协议" : "名称或 ID");
  find.setAttribute("aria-label", find.placeholder);
  objects.setAttribute("aria-label", title + "列表");
  for (const item of list) {
    const button = tag("button", "", "objectRow");
    button.type = "button";
    const protocols = item.protocols?.join(" · ") || "";
    const secondary = [item.id !== item.name && item.id, protocols].filter(Boolean).join(" · ");
    button.dataset.search = [item.name, item.id, protocols].join(" ").toLowerCase();
    const who = tag("span", "", "who");
    who.append(tag("span", item.name, "name"));
    if (secondary) who.append(tag("span", secondary, "sub"));
    button.append(who);
    if (scope === "provider" && item.values.codex === "as-sent")
      button.append(tag("span", "Codex 原样转发", "activeMode"));
    const arrow = tag("span", "›", "chevron");
    arrow.setAttribute("aria-hidden", "true");
    button.append(arrow);
    button.onclick = () => navigate(item.id);
    objects.append(button);
  }
  filterObjects();
}

/** 筛选时保留隐藏字段的草稿，并显示所有分区内的改动总数。 */
function filterRows() {
  const q = el("filter").value.trim().toLowerCase(),
    cat = el("grouping").value;
  let count = 0;
  const view = scope === "catalog" ? "all" : el("coverage").value;
  el("modeTip").textContent = el("coverage").selectedOptions[0].title;
  inputs.dataset.view = view;
  inputs.classList.toggle("searching", !!q);
  const available = new Set();
  for (const section of inputs.children) {
    const rows = [...section.querySelectorAll(".row")];
    for (const r of rows) {
      const support = r.dataset.support;
      const show =
        view === "all" || view === support || (view === "plus" && (support === "gap" || support === "extra"));
      if (show) available.add(section.dataset.title);
      r.hidden = !!(
        !show ||
        ((scope === "catalog" || scope === "file") && cat && cat !== section.dataset.title) ||
        (q && !section.dataset.title.toLowerCase().includes(q) && !r.dataset.search.includes(q))
      );
      if (!r.hidden) count++;
    }
    section.hidden = rows.every((x) => x.hidden);
  }
  el("found").textContent = count + " / " + Object.keys(original).length;
  el("noMatch").hidden = !!count || !current;
  if (!count)
    el("noMatchText").textContent =
      q || cat
        ? "未找到匹配项，请调整筛选条件。"
        : scope === "library" && current?.id === "library"
          ? "共享指令与路由已有原生控件。请查看全部设置，或返回资源库列表选择自定义 MCP 服务。"
          : "此目标没有符合当前筛选条件的设置。";
  // 筛选后只显示仍有可见字段的分类，保留已选分类以便切回。
  for (const opt of el("grouping").options)
    opt.hidden = !!opt.value && opt.value !== cat && !available.has(opt.value);
}

/** 更改目标后清空筛选，保存或撤销时保留当前视图。 */
function clearFilters() {
  el("filter").value = "";
  el("grouping").value = "";
}

/** 恢复一个控件的默认值，和其他编辑一样等待用户明确保存。 */
function putDefault(k, v) {
  const x = el(k);
  if (x.type === "checkbox") x.checked = x.value === v;
  else x.value = v;
  x.dispatchEvent(new Event("change", { bubbles: true }));
}

/** 从服务端声明生成与供应商表单相同的控件。 */
function grouped(fields) {
  const map = new Map();
  for (const f of fields) {
    if (!map.has(f.section)) map.set(f.section, []);
    map.get(f.section).push([f.key, f.label, f.code, f.help, f.kind, f.reset]);
  }
  return [...map];
}

/** 从已确认的配置重建表单，保留部分保存失败的字段。 */
function draw(id, pending = {}) {
  current = list.find((p) => p.id === id && p.values);
  drawDirectory();
  el("empty").hidden = !!current || (!id && !el("directory").hidden);
  el("fold").hidden = !current;
  el("toolsBar").hidden = !current;
  inputs.replaceChildren();
  original = {};
  toolbar();
  if (!current) {
    el("empty").textContent = id
      ? "当前目标没有可编辑的扩展设置。"
      : scope === "group"
        ? "请先保存一个路由组。"
        : scope === "model"
          ? "请先在供应商中选择模型。"
          : "请先在 Magpie 保存一个带协议地址的供应商。";
    return;
  }
  const data = current.fields ? grouped(current.fields) : sections;
  const cat = el("grouping"),
    was = cat.value;
  cat.replaceChildren(new Option("全部类别", ""));
  for (const [title, all] of data) {
    const fields = all.filter(([k]) => Object.hasOwn(current.values, k));
    if (!fields.length) continue;
    cat.add(new Option(title, title));
    const section = tag("section"),
      box = tag("div", "", "box"),
      head = tag("h2", title);
    section.dataset.title = title;
    if (title === "模型列表" && current.listOff) head.append(tag("small", "主编辑器已关闭获取模型列表"));
    for (const field of fields) {
      const k = field[0],
        reset = field[5];
      const node = row(field, pending[k] ?? current.values[k]);
      if (reset !== undefined) {
        const b = tag("button", "默认", "reset");
        b.type = "button";
        b.setAttribute("aria-label", field[1] + "恢复默认值");
        b.onclick = () => putDefault(k, reset);
        node.querySelector(".control").append(b);
      }
      box.append(node);
    }
    section.append(head, box);
    inputs.append(section);
  }
  cat.value = [...cat.options].some((o) => o.value === was) ? was : "";
  original = current.values;
  filterRows();
  update();
}

/** 所有操作均通过页面自己的服务，不向 Magpie 网关发送模型请求。 */
async function call(path, body = {}) {
  const res = await fetch(new URL(path, location.href), {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json", "X-Settings-Plus": nonce },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

/** 保存后重读目标。加载失败保留原有草稿，避免将其他分区的值显示到当前表单。 */
async function sync(save = false, nextScope = scope, id = requested) {
  if (busy) return;
  el("conflict").hidden = true;
  const pending = save ? diff() : {};
  let focusTarget;
  busy = true;
  update(false);
  status(save ? "正在写入并核对…" : "正在读取…");
  el("working").hidden = false;
  el("working").textContent = save ? "正在保存…" : "正在读取…";
  try {
    const data = save
      ? await call("save", { scope, ticket, id: current.id, version: current.version, changes: pending })
      : await call("list", { scope: nextScope, ticket, id });
    if (nextScope === "file" && (!ticket || expires < Date.now())) {
      closeFile();
      return;
    }
    el("gate").hidden = true;
    const switching = nextScope !== scope || requested !== id;
    const returning = nextScope === scope && !id && current && directories[scope] ? current.id : "";
    if (nextScope !== scope) el("findObject").value = "";
    if (switching) clearFilters();
    scope = nextScope;
    list = data.list;
    requested = id || (directories[scope] ? "" : list[0]?.id);
    draw(requested, data.error ? pending : {});
    if (switching && !panel) {
      window.scrollTo(0, 0);
      // 从长列表返回时，焦点跟随原对象，刷新后即使顺序变化也能定位。
      if (returning) {
        focusTarget = objects.children[list.findIndex((item) => item.id === returning)];
      } else if (current && directories[scope]) focusTarget = el("back");
    }
    if (data.error) status(data.error, "error");
    else if (save) status(scope === "file" ? "已写入并备份，必要时重启 Magpie" : "已保存并核对设置", "ok");
  } catch (err) {
    const message = err instanceof TypeError ? "服务连接失败，请重新打开页面。" : err.message;
    if (scope === "file" && message.includes("已锁定")) {
      closeFile();
      showGate();
    } else if (current) status(message, "error");
    else {
      el("fold").hidden = el("toolsBar").hidden = true;
      el("empty").textContent = message;
      el("empty").hidden = false;
    }
  } finally {
    busy = false;
    el("working").hidden = true;
    update(false);
    if (focusTarget && !focusTarget.hidden) {
      focusTarget.focus({ preventScroll: true });
      focusTarget.scrollIntoView({ block: "nearest" });
    }
    if (queued) {
      const target = queued;
      queued = null;
      navigate(target.id, target.scope);
    }
  }
}

/** 宿主沙盒禁用原生确认框，使用内嵌确认栏。 */
function ask(message, button, run) {
  confirmed = run;
  el("question").textContent = message;
  el("leave").textContent = button;
  el("conflict").hidden = false;
}

/** 切换分区、目标或刷新前处理未保存的输入。 */
function navigate(id, nextScope = scope) {
  if (busy) {
    queued = { id, scope: nextScope };
    return;
  }
  const go = () => {
    if (nextScope === "file" && (!ticket || expires <= Date.now())) {
      showGate();
      return;
    }
    if (scope === "file" && nextScope !== "file") {
      // 即便目标分区加载失败，也要先清掉已解锁的文件数据。
      void gate("lock");
      ticket = "";
      clearTimeout(timer);
      clearFileView();
      scope = nextScope;
      requested = id;
      toolbar();
    }
    sync(false, nextScope, id);
  };
  if (Object.keys(diff()).length) ask("有未保存的改动，确认放弃？", "放弃改动", go);
  else go();
}

/** 明确列出批量、联动和隐私影响，避免误保存。 */
function submit() {
  if (el("save").disabled || busy) return;
  const changes = diff(),
    notes = [];
  if (scope === "file" && Object.hasOwn(changes, "raw_fetchPrivate"))
    notes.push("保存后，转发内容中的链接可能访问你允许的私有网络地址。");
  if (scope === "agent" && changes.visible === "")
    notes.push("此操作还会清除该 Agent 的单项隐藏记录和仅已选限制。");
  if (scope === "general" && changes.autoGroup === "off") notes.push("关联自动组的 Agent 可能被转到单一供应商。");
  if (scope === "group" && changes.image === "yes") notes.push("分类器供应商会收到用户消息中的首张图片缩略图。");
  if (scope === "model" && current.id.endsWith("/*")) notes.push("改动将影响该供应商下的所有模型。");
  if (scope === "library") notes.push("Magpie 可能同步更新资源库关联的客户端文件。");
  if (scope === "file")
    notes.push("直接修改配置文件并覆盖上一份 .settings-plus.bak 备份。请确认类型和取值符合当前版本。");
  if (Object.keys(changes).some((k) => el(k).closest(".row").hidden)) notes.push("其中有被筛选条件隐藏的修改。");
  if (scope !== "file" && Object.keys(changes).length > 1) notes.push("多条命令可能分步生效。");
  if (notes.length) {
    const fields = Object.keys(changes)
      .map((k) => el(k).closest(".row").querySelector("label").textContent)
      .join("、");
    ask("保存「" + current.name + "」的" + fields + "？" + notes.join(""), "确认保存", () => sync(true));
  } else sync(true);
}

/** 接收宿主主题与右键入口事件。 */
function receive(e) {
  if (e.source !== parent || e.data?.magpie !== 1) return;
  const { event, data, result, id } = e.data;
  if (event === "theme" || id === "settings-plus") {
    const theme = data || result;
    if (!theme) return;
    document.documentElement.dataset.dark = String(theme.dark);
    // 服务页导航后不再运行 bridge.js，在这里接收同一组官方主题变量。
    const root = document.documentElement;
    root.toggleAttribute("data-wall", !!theme.wall);
    for (const key of [
      "bg",
      "card",
      "pane",
      "fg",
      "fg-2",
      "muted",
      "faint",
      "line",
      "accent",
      "accent-soft",
      "accent-fg",
      "green",
      "red",
      "font",
      "code",
    ])
      root.style.setProperty("--" + key, theme.tokens?.[key] || "");
  }
  if (!panel && event === "action") {
    if (data?.agent?.id) navigate(data.agent.id, "agent");
    if (data?.provider?.id) navigate(data.provider.id, "provider");
  }
  if (event === "visibility" && data.visible && el("gate").hidden && !busy && !Object.keys(diff()).length) sync();
}

const refreshCoverage = segments(el("coverage"), "按原生界面支持情况筛选", "modeTip");

/** 安装界面事件并向宿主报告嵌入面板高度。 */
function start() {
  document.body.classList.toggle("panel", panel);
  document.documentElement.dataset.dark = String(params.get("dark") === "1");
  el("fold").open = !panel;
  if (panel) el("form").prepend(el("toolsBar"));
  if (panel) {
    // 避免展开后容器高度反过来影响内容测量。
    new ResizeObserver(() =>
      parent.postMessage({ magpie: 1, method: "size", params: { height: document.body.offsetHeight + 5 } }, "*"),
    ).observe(document.body);
  }
  addEventListener("message", receive);
  if (parent !== window) parent.postMessage({ magpie: 1, id: "settings-plus", method: "hello" }, "*");
  el("issue").onclick = () => gate("issue");
  el("unlock").onclick = () => gate("verify");
  el("pin").onkeydown = (e) => {
    if (e.key === "Enter") gate("verify");
  };
  el("cancelGate").onclick = () => {
    el("gate").hidden = true;
    el("pin").value = "";
  };
  el("lock").onclick = () => {
    if (Object.keys(diff()).length) ask("锁定后将丢弃尚未保存的文件改动。", "锁定", closeFile);
    else closeFile();
  };
  toolbar();
  for (const button of el("tabs").children)
    button.onclick = () => {
      if (button.dataset.scope !== scope) navigate("", button.dataset.scope);
      else el("gate").hidden = true;
    };
  el("filter").oninput = el("grouping").onchange = filterRows;
  el("coverage").onchange = () => {
    el("grouping").value = "";
    filterRows();
  };
  el("showAll").onclick = () => {
    clearFilters();
    if (scope !== "catalog") el("coverage").value = "all";
    refreshCoverage();
    filterRows();
  };
  el("findObject").oninput = filterObjects;
  el("back").onclick = () => navigate("");
  el("reload").onclick = () => navigate(current?.id || requested);
  el("stay").onclick = () => {
    el("conflict").hidden = true;
  };
  el("leave").onclick = () => {
    el("conflict").hidden = true;
    confirmed();
  };
  el("undo").onclick = () => {
    el("conflict").hidden = true;
    draw(current.id);
  };
  form.oninput = form.onchange = () => update();
  // Magpie 在沙盒里禁用表单提交，直接处理按钮和保存快捷键。
  el("save").onclick = submit;
  el("panelReload").onclick = el("reload").onclick;
  addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (el("conflict").hidden) submit();
    }
  });
  sync();
}
start();

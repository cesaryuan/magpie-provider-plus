// 服务页接收宿主的主题与供应商选择，按本地草稿和上次读取结果的差异提交。
"use strict";
const nonce = document.currentScript.nonce;
const params = new URLSearchParams(location.hash.slice(1));
const panel = params.get("panel") === "1";
/** 按固定 ID 查找控件。 */
const el = id => document.getElementById(id);
const form = el("form"), picker = el("provider"), inputs = el("inputs");
let list = [], current, busy = false, requested = params.get("id"), confirmed;
let original = {};
const sections = [
  ["请求格式",[
    ["codex","原样转发 Codex 请求","codex=as-sent","保留 Responses Lite 工具、推理上下文和请求头。仅在上游支持该格式时开启。","as-sent"],
    ["tools","动态加载的工具","additional-tools","控制工具搜索结果在转为 Responses 时的位置。原生 Codex 转发通常保持默认。",[
      ["default","跟随 Magpie"],["on","保留在加载位置"],["off","合并到顶层 tools"]]],
    ["prompt","保留系统提示词","prompt=as-written","仅适用于旧版 Antigravity 内置订阅。社区插件自行决定如何处理。","as-written"]
  ]],
  ["模型列表",[
    ["refresh","自动刷新","refresh-every","最短 10 分钟。设为 off 后仅手动刷新。可输入 30m、6h 或 1d。","refresh"],
    ["rules","自动勾选模型","auto-include","每行一个通配符或 re: 正则，匹配供应商内的模型 ID。立即添加匹配项，清空规则会保留已选模型。","rules"]
  ]],
  ["等待与恢复",[
    ["patience","繁忙时额外等待","patience","仅直接请求此供应商时生效。常规重试后再等待 1–240 秒，路由组使用自己的设置。","patience"],
    ["quota","额度耗尽后恢复","quota-rest","上游未指定恢复时间时生效。可填 30m、6h、08:00，或带时区的 00:00+08:00。","quota"],
    ["cap","连续失败的退避上限","rest-cap","可填 1 分钟到 8 天。关闭普通失败退避后，明确限流或额度耗尽仍会暂停。","cap"]
  ]],
  ["供应商信息",[
    ["family","模型分类标签","family","供模型可见性规则使用。","例如 relay"],
    ["website","供应商网站","website","填写公开页面地址。","https://example.com"],
    ["keysUrl","密钥管理页面","keys","仅填写管理页面的网址，请勿填写密钥。","https://example.com/keys"]
  ]]
];
const presets = {
  patience:[["default","默认 · 60 秒"],["off","不额外等待"],["30s","30 秒"],["120s","2 分钟"],["240s","4 分钟"]],
  quota:[["default","默认 · 15 分钟"],["30m","30 分钟"],["360m","6 小时"],["00:00+08:00","北京时间 00:00"]],
  cap:[["default","默认 · 失败 10 分 / 限流 30 分"],["off","关闭普通失败退避"],["5m","5 分钟"],["60m","1 小时"]],
  refresh:[["off","仅手动刷新"],["10m","10 分钟"],["30m","30 分钟"],["60m","1 小时"],["360m","6 小时"],["1440m","1 天"]]
};

/** 创建文本节点，供应商名称与用户输入始终按文本显示。 */
function tag(name,text,cls) {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

/** 读取控件真正代表的 CLI 值。 */
function value(k) {
  const x = el(k);
  if (x.type === "checkbox") return x.checked ? x.value : "default";
  if (x.tagName === "SELECT" && x.value === "custom") return el(k+"Text").value.trim();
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
function status(s,kind="") {
  el("status").textContent = s;
  el("status").dataset.kind = kind;
}

/** 同步未保存标记与可用操作。 */
function update(announce=true) {
  const changes = diff(), n = Object.keys(changes).length;
  for (const k of Object.keys(original)) el(k).closest(".row").classList.toggle("changed",Object.hasOwn(changes,k));
  el("save").disabled = el("undo").disabled = !n || busy;
  inputs.disabled = picker.disabled = el("reload").disabled = el("panelReload").disabled = busy;
  if (announce) status(n ? n+" 项改动尚未保存" : panel ? "请单独保存此处的改动" : "已与本机配置同步");
  el("brief").textContent = n ? n+" 项待保存" : current?.values.codex === "as-sent" ? "Codex 原样转发已开" : "";
}

/** 渲染一个有标签、说明和可访问名称的设置控件。 */
function row([key,title,code,help,kind],v) {
  const wrap = tag("div","","row"), copy = tag("div","","copy"), line = tag("div","","line");
  const label = tag("label",title), description = tag("div",help,"help"), control = tag("div","","control");
  label.htmlFor = key;
  description.id = key+"Hint";
  line.append(label,tag("code",code));
  copy.append(line,description);
  wrap.append(copy,control);
  let x;
  if (kind === "as-sent" || kind === "as-written") {
    wrap.classList.add("switch");
    x = tag("input");
    x.type = "checkbox";
    x.setAttribute("role","switch");
    x.value = kind;
    x.checked = v === kind;
    const state = tag("span","","state");
    // 文字同时表达状态，不依赖颜色。
    x.onchange = () => { state.textContent = x.checked ? "已开启" : "已关闭"; };
    x.onchange();
    control.append(state,x);
  } else if (Array.isArray(kind) || presets[key]) {
    x = tag("select");
    control.append(x);
    if (key === "refresh" && !v) {
      const opt = new Option(current.remote ? "自动 · 每 10 分钟" : "跟随 Magpie","");
      x.add(opt);
      description.textContent += " 设定后 CLI 仅支持指定周期或关闭。";
    }
    for (const [val,text] of presets[key] || kind) x.add(new Option(text,val));
    if (presets[key]) {
      const extra = tag("input");
      extra.id = key+"Text";
      extra.setAttribute("aria-label",title+"自定义值");
      extra.placeholder = {refresh:"例如 2h",cap:"例如 45m",patience:"例如 90s",quota:"例如 00:00+08:00"}[key];
      const custom = !Array.from(x.options).some(opt=>opt.value === v);
      extra.hidden = !custom;
      extra.value = custom ? v : "";
      x.add(new Option("自定义…","custom"));
      x.value = custom ? "custom" : v;
      // 自定义值由服务校验，空输入也须可触发错误提示。
      x.onchange = () => { extra.hidden = x.value !== "custom"; if (!extra.hidden) extra.focus(); };
      control.append(extra);
    } else x.value = v;
  } else {
    x = tag(kind === "rules" ? "textarea" : "input");
    x.placeholder = kind === "rules" ? "auto/gpt-*\ngroup/gpt-*" : kind;
    x.value = v;
    x.spellcheck = false;
    control.append(x);
  }
  x.id = key;
  x.setAttribute("aria-describedby",description.id);
  return wrap;
}

/** 从已确认的配置重建表单，保留部分保存失败的字段。 */
function draw(id,pending={}) {
  current = list.find(p => p.id === id);
  picker.replaceChildren(...list.map(p => new Option(p.name === p.id ? p.id : p.name+" · "+p.id,p.id)));
  picker.value = current?.id || "";
  el("empty").hidden = !!current;
  el("fold").hidden = !current;
  inputs.replaceChildren();
  original = {};
  if (!current) {
    el("empty").textContent = id ? "此供应商没有可编辑的扩展设置。" : "请先在 Magpie 保存一个带协议地址的供应商。";
    return;
  }
  for (const [title,all] of sections) {
    const fields = all.filter(([k]) => Object.hasOwn(current.values,k));
    if (!fields.length) continue;
    const section = tag("section"), box = tag("div","","box"), head = tag("h2",title);
    if (title === "模型列表" && current.listOff) head.append(tag("small","主编辑器已关闭获取模型列表"));
    for (const field of fields) {
      const k = field[0];
      box.append(row(field,pending[k] ?? current.values[k]));
    }
    section.append(head,box);
    inputs.append(section);
  }
  original = current.values;
  update();
}

/** 所有操作均通过页面自己的服务，不向 Magpie 网关发送模型请求。 */
async function call(path,body={}) {
  const res = await fetch(new URL(path,location.href),{method:"POST",credentials:"omit",
    headers:{"Content-Type":"application/json","X-Provider-Plus":nonce},body:JSON.stringify(body)});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

/** 重载或保存；保留未成功提交的值并明确提示。 */
async function sync(save=false) {
  if (busy) return;
  el("conflict").hidden = true;
  const pending = save ? diff() : {};
  busy = true;
  update(false);
  status(save ? "正在写入并核对…" : "正在读取…");
  try {
    const data = save ? await call("save",{id:current.id,version:current.version,changes:pending}) : await call("list");
    list = data.list;
    // 右键打开不支持的供应商时，不自动改选第一项。
    const id = requested || (panel ? undefined : list[0]?.id);
    draw(id,data.error ? pending : {});
    if (data.error) status(data.error,"error");
    else if (save) status("已保存并核对设置","ok");
    requested = id;
  } catch (err) {
    const message = err instanceof TypeError ? "服务连接失败，请重新打开页面。" : err.message;
    if (current) status(message,"error");
    else {
      // 首次读取失败时面板尚未展开，错误必须显示在折叠区域外。
      el("fold").hidden = true;
      el("empty").textContent = message;
      el("empty").hidden = false;
    }
  } finally {
    busy = false;
    update(false);
  }
}

/** 切换目标或刷新时，显式询问是否放弃编辑。 */
function navigate(id,reload=false) {
  if (busy) { if (!current || !Object.keys(diff()).length) requested = id; return; }
  if (current) picker.value = current.id;
  // 宿主沙盒不支持原生 confirm。
  confirmed = () => {
    requested = id;
    if (reload || !list.some(p=>p.id === id)) sync();
    else draw(id);
  };
  if (Object.keys(diff()).length) el("conflict").hidden = false;
  else confirmed();
}

/** 接收宿主主题与右键入口事件。 */
function receive(e) {
  if (e.source !== parent || e.data?.magpie !== 1) return;
  const {event,data,result,id} = e.data;
  if (event === "theme" || id === "provider-plus") {
    const theme = data || result;
    if (!theme) return;
    document.documentElement.dataset.dark = String(theme.dark);
    const tokens = theme.tokens || {};
    for (const [key,src] of Object.entries({canvas:"bg",paper:"card",ink:"fg",stroke:"line",muted:"muted"}))
      if (tokens[src]) document.documentElement.style.setProperty("--"+key,tokens[src]);
  }
  if (!panel && event === "action" && data?.provider) {
    if (busy && !current) requested = data.provider.id;
    else navigate(data.provider.id,true);
  }
  if (event === "visibility" && data.visible && !busy && !Object.keys(diff()).length) sync();
}

/** 安装界面事件并向宿主报告嵌入面板高度。 */
function start() {
  document.body.classList.toggle("panel",panel);
  document.documentElement.dataset.dark = String(params.get("dark") === "1");
  el("fold").open = !panel;
  if (panel) {
    // 避免展开后容器高度反过来影响内容测量。
    new ResizeObserver(() => parent.postMessage({magpie:1,method:"size",params:{height:document.body.offsetHeight+5}},"*")).observe(document.body);
  }
  addEventListener("message",receive);
  if (parent !== window) parent.postMessage({magpie:1,id:"provider-plus",method:"hello"},"*");
  picker.onchange = () => navigate(picker.value);
  el("reload").onclick = () => navigate(current?.id || requested,true);
  el("stay").onclick = () => { el("conflict").hidden = true; };
  el("leave").onclick = () => { el("conflict").hidden = true; confirmed(); };
  el("undo").onclick = () => { el("conflict").hidden = true; draw(current.id); };
  form.oninput = form.onchange = () => update();
  // Magpie 在沙盒里禁用表单提交，直接处理按钮和保存快捷键。
  el("save").onclick = () => sync(true);
  el("panelReload").onclick = el("reload").onclick;
  addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (!el("save").disabled) sync(true);
    }
  });
  sync();
}
start();

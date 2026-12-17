// 从 Magpie 取得入口上下文，再导航到插件服务提供的编辑器。
let actionId = "",
  agentId = "";
// 首次从右键菜单进入时，动作消息可能先于或晚于 hello。
magpie.onAction((event) => {
  actionId = event.provider?.id || "";
  agentId = event.agent?.id || "";
});

/** 桌面面板和独立页共用编辑器，Web 面板没有服务代理。 */
async function launch() {
  const theme = await magpie.ready;
  const panel = magpie.context?.provider;
  const options = await magpie.options.get();
  if (panel && !location.hostname.endsWith("wails.localhost") && location.protocol !== "wails:") {
    document.querySelector("#hint").textContent = "请在供应商列表右键选择「供应商高级设置」。";
    return;
  }
  const configured = Number(options?.port);
  const port = Number.isInteger(configured) && configured >= 1 && configured <= 65535 ? configured : 43967;
  const url = new URL(magpie.service || "http://127.0.0.1:" + port + "/");
  // 等待宿主在页面就绪时发出的首次菜单动作。
  await new Promise((resolve) => setTimeout(resolve, 90));
  url.hash = new URLSearchParams({
    id: panel?.id || agentId || actionId,
    scope: panel || actionId ? "provider" : agentId ? "agent" : "general",
    panel: panel ? "1" : "0",
    dark: theme.dark ? "1" : "0",
  });
  location.replace(url.href);
}
// 插件尚未加载时保持可读提示。
launch().catch(() => {
  document.querySelector("#hint").textContent = "无法连接 Magpie，请重新打开设置。";
});

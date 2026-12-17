// Magpie 在 Bun 宿主中加载此入口。在回环地址提供界面，将常规修改交给 CLI，文件模式单独验证。
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileList, unlock } from "./file-mode.js";
import { advancedList } from "./advanced.js";
import { Notice, cli } from "./runtime.js";
import { startService } from "./service.js";
import manifest from "./package.json";
import { providers, save } from "./settings.js";

/** 读取固定的页面资源，避免向插件页面开放文件路径。 */
function asset(name) {
  return readFileSync(new URL("./editor/" + name, import.meta.url), "utf8");
}

/** 只向持有本次页面令牌的沙盒发送设置值。 */
export async function SettingsPlus(_input, options) {
  const configured = Number(options?.port);
  const validPort = Number.isInteger(configured) && configured >= 1 && configured <= 65535;
  const port = validPort ? configured : manifest.magpie.page.service.port;
  const token = randomBytes(32).toString("hex");
  const html = asset("index.html")
    .replace("/*THEME*/", () => asset("style.css"))
    .replace("/*CLIENT*/", () => asset("coverage.js") + "\n" + asset("app.js"))
    .replaceAll("__NONCE__", token);
  const headers = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
  const cors = {
    ...headers,
    "Access-Control-Allow-Origin": "null",
    "Access-Control-Allow-Headers": "content-type, x-settings-plus",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  // CLI 按安装路径或包名定位插件，宿主传入的临时端口和手动指定的端口均不覆盖。
  const target = /[\\/]node_modules[\\/]magpie-settings-plus$/.test(import.meta.dir)
    ? manifest.name
    : import.meta.dir;
  const publish =
    !validPort || options.autoPort === port
      ? (next) => cli(["plugin", "options", target, JSON.stringify({ ...options, port: next, autoPort: next })])
      : undefined;
  await startService(
    port,
    // Magpie 的 iframe 使用不透明来源；页面本身不提供跨域读取。
    async (req, host, path) => {
      if (path === "/" && ["GET", "HEAD"].includes(req.method)) {
        const csp =
          "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" +
          token +
          "'; connect-src 'self' http://" +
          host +
          "; base-uri 'none'; form-action 'none'; frame-ancestors 'self' wails: http://wails.localhost https://wails.localhost";
        return new Response(html, {
          headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp },
        });
      }
      if (!["/list", "/save", "/unlock"].includes(path)) return new Response(null, { status: 404 });
      const origin = req.headers.get("origin");
      if (origin && origin !== "null" && origin !== "http://" + host) return new Response(null, { status: 403 });
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (
        req.method !== "POST" ||
        req.headers.get("x-settings-plus") !== token ||
        req.headers.get("content-type") !== "application/json"
      )
        return new Response(null, { status: 403 });
      try {
        const data = await req.json();
        const result =
          path === "/unlock"
            ? await unlock(data)
            : path === "/save"
              ? await save(data)
              : data.scope === "file"
                ? await fileList(data)
                : data.scope && data.scope !== "provider"
                  ? await advancedList(data.scope, data.id)
                  : { list: await providers() };
        return Response.json(result, { headers: cors });
      } catch (err) {
        return Response.json(
          { error: err instanceof Notice ? err.message : "无法处理设置，请重新加载。" },
          { headers: cors, status: 400 },
        );
      }
    },
    publish,
  );
  return {};
}

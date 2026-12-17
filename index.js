// Magpie 在 Bun 宿主中加载此入口。仅启动回环页面服务，配置写入交给本机 CLI。
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { providers, save, Notice } from "./settings.js";

/** 读取固定的页面资源，避免向插件页面开放文件路径。 */
function asset(name) {
  return readFileSync(new URL("./editor/" + name, import.meta.url), "utf8");
}

/** 只向持有本次页面令牌的沙盒发送设置值。 */
export async function ProviderPlus(_input, options) {
  const port = Number(options?.port) || 43967;
  const host = "127.0.0.1:" + port;
  const token = randomBytes(32).toString("hex");
  const html = asset("index.html").replace("/*THEME*/", () => asset("style.css"))
    .replace("/*CLIENT*/", () => asset("app.js")).replaceAll("__NONCE__", token);
  const headers = {"Cache-Control":"no-store", "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff"};
  const cors = {...headers, "Access-Control-Allow-Origin":"null", "Access-Control-Allow-Headers":"content-type, x-provider-plus",
    "Access-Control-Allow-Methods":"POST, OPTIONS"};
  Bun.serve({
    hostname:"127.0.0.1", port, maxRequestBodySize:65536, idleTimeout:120,
    // Magpie 的 iframe 使用不透明来源；页面本身不提供跨域读取。
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (req.headers.get("host") !== host) return new Response(null,{status:403});
      if (path === "/" && ["GET","HEAD"].includes(req.method)) {
        const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + token +
          "'; connect-src 'self' http://" + host + "; base-uri 'none'; form-action 'none'; frame-ancestors 'self' wails: http://wails.localhost https://wails.localhost";
        return new Response(html, {headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":csp}});
      }
      if (!["/list","/save"].includes(path)) return new Response(null,{status:404});
      const origin = req.headers.get("origin");
      if (origin && origin !== "null" && origin !== "http://" + host) return new Response(null,{status:403});
      if (req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
      if (req.method !== "POST" || req.headers.get("x-provider-plus") !== token ||
          req.headers.get("content-type") !== "application/json") return new Response(null,{status:403});
      try {
        const result = path === "/list" ? {list:await providers()} : await save(await req.json());
        return Response.json(result,{headers:cors});
      } catch (err) {
        return Response.json({error:err instanceof Notice ? err.message : "无法处理设置，请重新加载。"}, {headers:cors,status:400});
      }
    }
  });
  return {};
}

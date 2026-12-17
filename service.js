import { createHash } from "node:crypto";
import manifest from "./package.json";

// 同一配置、安装位置与版本的宿主可共用服务，避免在别的用户实例上打开设置。
const instance = createHash("sha256")
  .update(
    JSON.stringify([
      manifest.version,
      import.meta.dir,
      process.env.XDG_CONFIG_HOME,
      process.env.HOME,
      process.env.MAGPIE_EXE,
    ]),
  )
  .digest("hex");
const local = new Map();

/** 只探测本机的服务标记，不发送页面令牌或配置，不跟随重定向。 */
async function sameService(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/settings-plus/health`, {
      method: "HEAD",
      redirect: "error",
      proxy: null,
      signal: AbortSignal.timeout(400),
    });
    return response.status === 204 && response.headers.get("X-Settings-Plus-Instance") === instance;
  } catch {
    return false;
  }
}

/** 在宿主重启时等待旧监听器释放，持续冲突则同步新端口给 Magpie 的页面代理。 */
export async function startService(port, handle, publish) {
  /** 端口 0 由系统分配，监听成功后才向宿主公布。 */
  function listen(requested) {
    const service = Bun.serve({
      hostname: "127.0.0.1",
      port: requested,
      maxRequestBodySize: 65536,
      idleTimeout: 120,
      fetch(req, server) {
        const host = "127.0.0.1:" + server.port;
        if (req.headers.get("host") !== host) return new Response(null, { status: 403 });
        const path = new URL(req.url).pathname;
        if (req.method === "HEAD" && path === "/settings-plus/health")
          return new Response(null, {
            status: 204,
            headers: { "X-Settings-Plus-Instance": instance, "Cache-Control": "no-store" },
          });
        return handle(req, host, path);
      },
    });
    return service;
  }
  for (const delay of [0, 100, 250, 500]) {
    if (delay) await Bun.sleep(delay);
    try {
      const server = listen(port);
      local.set(port, server);
      return server;
    } catch (err) {
      if (err.code !== "EADDRINUSE") throw err;
      if (local.has(port)) return local.get(port);
    }
  }
  if (await sameService(port)) {
    // 多个 Magpie 进程可能同时存在，原进程退出后由仍在运行的宿主接手。
    const retry = setInterval(() => {
      try {
        local.set(port, listen(port));
        clearInterval(retry);
      } catch (err) {
        if (err.code !== "EADDRINUSE") clearInterval(retry);
      }
    }, 2000);
    retry.unref();
    return;
  }
  if (!publish) throw new Error(`本机端口 ${port} 已被占用，请修改 Magpie Settings Plus 的 port 选项`);
  const server = listen(0);
  try {
    await publish(server.port);
    local.set(server.port, server);
    return server;
  } catch {
    server.stop(true);
    throw new Error(`本机端口 ${port} 已被占用，自动切换失败，请通过 magpie plugin options 手动指定空闲端口`);
  }
}

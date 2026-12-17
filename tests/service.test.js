// 用真实回环监听器模拟宿主交接与端口冲突，测试进程不写 Magpie 配置。
import { expect, test } from "bun:test";
import { startService } from "../service.js";

/** 让系统分配测试端口。 */
function occupy() {
  return Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("other") });
}

/** 读取服务的实际响应，避免只检查监听状态。 */
async function visit(port) {
  const response = await fetch(`http://127.0.0.1:${port}/`, { proxy: null });
  return response.text();
}

test("宿主交接后保留原端口，重复初始化仍可访问原页面", async () => {
  const old = occupy();
  const port = old.port;
  const release = setTimeout(() => old.stop(true), 60);
  let server;
  try {
    server = await startService(port, () => new Response("editor"));
    await startService(port, () => new Response("duplicate"));
    expect(await visit(port)).toBe("editor");
  } finally {
    clearTimeout(release);
    old.stop(true);
    server?.stop(true);
  }
});

test("端口持续被占用时通知宿主新端口，旧服务不受影响", async () => {
  const old = occupy();
  let server, published;
  try {
    server = await startService(
      old.port,
      () => new Response("editor"),
      async (port) => {
        published = port;
      },
    );
    expect(await visit(old.port)).toBe("other");
    expect(await visit(published)).toBe("editor");
  } finally {
    old.stop(true);
    server?.stop(true);
  }
});

test("手动指定的端口冲突时保留原服务，写回失败时释放备用端口", async () => {
  const old = occupy();
  let next;
  try {
    await expect(startService(old.port, () => new Response("editor"))).rejects.toThrow("port");
    await expect(
      startService(
        old.port,
        () => new Response("editor"),
        async (port) => {
          next = port;
          throw new Error("read-only");
        },
      ),
    ).rejects.toThrow("自动切换失败");
    expect(await visit(old.port)).toBe("other");
    const check = Bun.serve({ hostname: "127.0.0.1", port: next, fetch: () => new Response("released") });
    try {
      expect(await visit(next)).toBe("released");
    } finally {
      check.stop(true);
    }
  } finally {
    old.stop(true);
  }
});

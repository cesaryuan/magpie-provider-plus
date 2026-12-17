// 使用独立临时目录验证分区读写与备份，测试期间不会启动本机 Magpie。
import { afterAll, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const tmp = await mkdtemp(join(tmpdir(), "magpie-plus-test-"));
const dir = join(tmp, "magpie");
await mkdir(dir);
process.env.XDG_CONFIG_HOME = tmp;
process.env.MAGPIE_EXE = join(tmp, "no-such-exe");
const { fileList, unlock } = await import("../file-mode.js");
const { providers, save } = await import("../settings.js");
const { advancedList } = await import("../advanced.js");
const settings = join(dir, "settings.json"),
  vendors = join(dir, "providers.json");
const original =
  '{"unknown":9007199254740993,"githubToken":"private-string","agentContexts":{"codex":{"*":120000}}}';
await writeFile(settings, original);
await writeFile(
  vendors,
  JSON.stringify({
    providers: [
      { id: "one", responses: "https://example.invalid", key: "private-string", codexAsSent: true },
      { id: "two", chat: "https://example.invalid" },
      { id: "codex" },
    ],
  }),
);
afterAll(async () => {
  await rm(tmp, { recursive: true, force: true });
});

/** 模拟配置目录所有者解锁。 */
async function openFile() {
  const { file } = await unlock({ action: "issue" });
  const code = (await readFile(join(dir, file), "utf8")).trim();
  return (await unlock({ action: "verify", code })).ticket;
}

test("供应商菜单隐藏不支持的设置和订阅记录", async () => {
  const list = await providers();
  expect(list.map((row) => row.id)).toEqual(["one", "two"]);
  expect(list[0].values.codex).toBe("as-sent");
  expect(list[1].values.codex).toBeUndefined();
  expect(JSON.stringify(list)).not.toContain("private-string");
});

test("禁止非法压缩设置与跨分区写入", async () => {
  const { list } = await advancedList("agent", "codex");
  const row = list.find((p) => p.id === "codex");
  const target = { scope: "agent", id: row.id, version: row.version };
  expect(row.values.windows).toBe("*=120000");
  await expect(save({ ...target, changes: { pct: "105" } })).rejects.toThrow("百分比");
  await expect(save({ ...target, changes: { codex: "as-sent" } })).rejects.toThrow("选项");
});

test("文件模式拒绝未授权请求、非法类型、敏感字段及过期编辑，保留备份和未知数字精度", async () => {
  await expect(fileList({})).rejects.toThrow("锁定");
  const ticket = await openFile();
  const { list } = await fileList({ ticket });
  expect(JSON.stringify(list)).not.toContain("private-string");
  const target = { scope: "file", ticket, id: "settings", version: list[0].version };
  await expect(save({ ...target, changes: { raw_githubToken: "overwrite" } })).rejects.toThrow("不允许");
  await expect(save({ ...target, changes: { raw_agentContexts: '{"codex":{"*":"bad"}}' } })).rejects.toThrow(
    "必须符合",
  );
  const next = await save({ ...target, changes: { raw_orcaCodexAsTUI: "true" } });
  expect(next.list[0].values.raw_orcaCodexAsTUI).toBe("true");
  expect(await readFile(settings + ".settings-plus.bak", "utf8")).toBe(original);
  expect(await readFile(settings, "utf8")).toContain("9007199254740993");
  await expect(save({ ...target, changes: { raw_orcaCodexAsTUI: "false" } })).rejects.toThrow("变动");
  await unlock({ action: "lock", ticket });
  await expect(fileList({ ticket })).rejects.toThrow("锁定");
});

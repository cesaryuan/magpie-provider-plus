import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";

const run = promisify(execFile);
const exe = process.env.MAGPIE_EXE;

/** 只把插件自己产生的错误返回界面，避免回显 CLI 输出中的供应商资料。 */
export class Notice extends Error {}

/** 与本机 CLI 选用相同配置目录，便携版有歧义时停止写入。 */
export function configFile() {
  if (!exe || !isAbsolute(exe)) throw new Notice("未收到 Magpie 主程序路径，请从插件页面打开。");
  const xdg = process.env.XDG_CONFIG_HOME || "";
  const file = join(isAbsolute(xdg) ? xdg : join(homedir(), ".config"), "magpie", "providers.json");
  const portable = join(dirname(exe), "data", "providers.json");
  if (existsSync(join(dirname(exe), ".portable"))) return portable;
  if (existsSync(portable)) {
    if (existsSync(file)) throw new Notice("同时发现便携和安装版配置，请确认 Magpie 数据目录。");
    return portable;
  }
  return file;
}

/** CLI 使用参数数组传值，不经 shell 解释。 */
export async function cli(args) {
  configFile();
  const { stdout } = await run(exe, args, {
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 4 * 1024 * 1024,
    encoding: "utf8",
  });
  return stdout;
}

/** 根据可编辑字段生成一致的版本号。 */
export function versionOf(item) {
  return createHash("sha256").update(JSON.stringify(item)).digest("hex");
}

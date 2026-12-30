// 복사본. 원본은 plugins/kit/host-server.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { hostRpc } from "./host-rpc";

export function registerHost(server: PluginServerContext) {
  server.handle(hostRpc, async () => {
    // Paseo 0.22.3 does not expose the installation host on the server context.
    const home = process.env.PASEO_HOME || path.join(os.homedir(), ".paseo");
    return (await readFile(path.join(home, "server-id"), "utf8")).trim();
  });
}

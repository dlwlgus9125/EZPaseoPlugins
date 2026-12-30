import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { secretaryHomeRpc } from "./shared/rpc";

import { registerHost } from "./server/kit/host-server";

export default function contribute(server: PluginServerContext) {
  registerHost(server);
  server.handle(secretaryHomeRpc, async () => {
    const cwd = path.join(process.env.PASEO_HOME || path.join(os.homedir(), ".paseo"), "plugin-data", "ez-secretary");
    await fs.mkdir(cwd, { recursive: true }); return { cwd };
  });
  return () => {};
}

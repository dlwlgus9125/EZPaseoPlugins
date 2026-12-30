import type { PluginServerContext } from "@getpaseo/plugin/server";
import { registerHost } from "./server/kit/host-server";

export default function contribute(server: PluginServerContext) {
  registerHost(server);
  return () => {};
}

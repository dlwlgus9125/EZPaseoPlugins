import type { PluginHostSummary, PluginScreenParams } from "@getpaseo/plugin/client";

export type OpenHub = (params: PluginScreenParams) => void;
export const hubSettle = 15_000;

export function hostRows(
  hosts: readonly PluginHostSummary[], here: string, waiting: number,
  offers: ReadonlyMap<string, OpenHub>, counts: ReadonlyMap<string, number>,
  onlineSince: ReadonlyMap<string, number>, now: number,
) {
  return hosts.map(({ serverId: id, label, status }) => {
    const current = id === here, online = status === "online", offer = offers.get(id);
    const since = onlineSince.get(id);
    const state = status === "offline" || status === "error" ? "offline"
      : online && (current || offer) ? "ready"
      : online && since !== undefined && now - since >= hubSettle ? "unavailable" : "pending";
    return {
      id, label, current, state,
      count: state === "ready" ? current ? waiting : counts.get(id) ?? 0 : 0,
      open: state === "ready" && !current ? offer : undefined,
    };
  });
}
export type HostRow = ReturnType<typeof hostRows>[number];

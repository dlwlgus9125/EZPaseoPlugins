// 복사본. 원본은 plugins/kit/entry.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 입구를 맡은 곳을 묻고, 화면을 가진 쪽에는 칸 안에 그릴 부품을 받는다.
import { useSyncExternalStore, type ComponentType } from "react";
import { useHosts, type PluginScreenProps } from "@getpaseo/plugin/client";
import { hostSignal, type InstallationHost } from "./host-signal";

type Entry = "graph" | "slides" | "day" | "secretary" | "side";
const entries = hostSignal<Entry, true | "pending">("entry");

export const entryState = entries.read;
export const subscribeEntries = entries.subscribe;
export const entryHandled = (entry: Entry, hostId: string, onlyHost = false) => {
  const state = entryState(entry, hostId, onlyHost ? "lookup" : undefined);
  return state === true || state === "pending" && entry !== "side";
};
export function useEntryHandled(entry: Entry, hostId: string) {
  const hosts = useHosts(), onlyHost = hosts.length === 1 && hosts[0].serverId === hostId;
  return useSyncExternalStore(subscribeEntries, () => entryHandled(entry, hostId, onlyHost));
}
export const handleEntries = (owned: readonly Entry[], host: InstallationHost) => {
  const handles = (entry: Entry) => owned.includes(entry) ? true : undefined;
  // In a single-host client, even an installation still looking up its host is local.
  return entries.offer(host, handles, entry => handles(entry) ? "pending" : undefined);
};

/** 화면을 가진 쪽이 칸 안에 그릴 부품을 내준다. 여는 자리는 받은 쪽이 정한다. */
export type Page = ComponentType<{ theme: PluginScreenProps["theme"]; compact: boolean }>;
type PageName = "day" | "care-memory";
const pages = hostSignal<PageName, Page>("page");
export const page = pages.read;
export const usePage = (key: PageName, hostId: string, when?: "after-startup") => useSyncExternalStore(pages.subscribe, () => page(key, hostId, when));
export const offerPages = (own: Partial<Record<PageName, Page>>, host: InstallationHost) => pages.offer(host, key => own[key]);

type SideKind = "graph" | "slides";
export type SideTile = {
  name: string;
  icon: string;
  open(workspaceId: string, agentId?: string): void;
  Early?: ComponentType<{ hostId: string; workspaceId: string; agentId: string }>;
};
const tiles = hostSignal<SideKind, SideTile>("side-tile");
export const sideTile = tiles.read;
export const useSideTile = (kind: SideKind, hostId: string, when?: "after-startup") => useSyncExternalStore(tiles.subscribe, () => sideTile(kind, hostId, when));
export const offerSideTile = (kind: SideKind, tile: SideTile, host: InstallationHost) => tiles.offer(host, key => key === kind ? tile : undefined);

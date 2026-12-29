// 복사본. 원본은 plugins/kit/entry.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 입구를 맡은 곳을 묻고, 화면을 가진 쪽에는 칸 안에 그릴 부품을 받는다.
import { useSyncExternalStore, type ComponentType } from "react";
import { DeviceEventEmitter } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";

function signal<T, Answer>(name: string) {
  const ask = `${name}:ask`, changed = `${name}:changed`;
  type Question = { key: T; answer?: Answer };
  return {
    read(key: T) {
      const question: Question = { key };
      DeviceEventEmitter.emit(ask, question);
      return question.answer;
    },
    subscribe(update: () => void) {
      const listener = DeviceEventEmitter.addListener(changed, update);
      return () => listener.remove();
    },
    offer(answer: (key: T) => Answer | undefined) {
      const listener = DeviceEventEmitter.addListener(ask, (question: Question) => {
        question.answer ??= answer(question.key);
      });
      DeviceEventEmitter.emit(changed);
      return () => { listener.remove(); DeviceEventEmitter.emit(changed); };
    },
  };
}

type Entry = "graph" | "slides" | "day" | "secretary" | "side";
const entries = signal<Entry, true>("ez:entry");

export const entryHandled = (entry: Entry) => entries.read(entry) === true;
export const useEntryHandled = (entry: Entry) => useSyncExternalStore(entries.subscribe, () => entryHandled(entry));
export const handleEntries = (owned: readonly Entry[]) => entries.offer(entry => owned.includes(entry) ? true : undefined);

/** 화면을 가진 쪽이 칸 안에 그릴 부품을 내준다. 여는 자리는 받은 쪽이 정한다. */
export type Page = ComponentType<{ theme: PluginScreenProps["theme"]; compact: boolean }>;
type PageName = "day" | "care-memory";
const pages = signal<PageName, Page>("ez:page");
export const page = pages.read;
export const usePage = (key: PageName) => useSyncExternalStore(pages.subscribe, () => page(key));
export const offerPages = (own: Partial<Record<PageName, Page>>) => pages.offer(key => own[key]);

type SideKind = "graph" | "slides";
export type SideTile = {
  name: string;
  icon: string;
  open(workspaceId: string, agentId?: string): void;
  Early?: ComponentType<{ workspaceId: string; agentId: string }>;
};
const tiles = signal<SideKind, SideTile>("ez:side-tile");
export const sideTile = tiles.read;
export const useSideTile = (kind: SideKind) => useSyncExternalStore(tiles.subscribe, () => sideTile(kind));
export const offerSideTile = (kind: SideKind, tile: SideTile) => tiles.offer(key => key === kind ? tile : undefined);

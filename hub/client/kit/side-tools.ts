// 복사본. 원본은 plugins/kit/side-tools.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { PluginWorkspaceLayout as Layout, PluginLayoutTab as Tab } from "@getpaseo/plugin/client";

export const side = { type: "explorer" } as const;

/** 본문에 있던 탭을 오른쪽 칸으로 옮긴다. 그 탭만 있던 자리에는 앱이 빈 "새 탭"을 채운다. 그것을 닫으면 자리도 없어진다. */
export function toSide(layout: Layout, tab: Tab) {
  const pane = () => layout.get().panes.find(pane => pane.kind === "main" && pane.id === tab.paneId), alone = pane()?.tabIds.length === 1;
  layout.move(tab.id, side);
  const filler = alone && layout.get().panes.filter(pane => pane.kind === "main").length > 1 && pane()?.activeTabId;
  if (filler) layout.close(filler);
}
export function focusTab(layout: Layout, tab: Tab) { toSide(layout, tab); layout.focus(tab.id); }

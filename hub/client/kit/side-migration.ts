// 복사본. 원본은 plugins/kit/side-migration.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { PluginClientContext, PluginLayoutTab, PluginWorkspaceLayout as Layout } from "@getpaseo/plugin/client";
import { entryState, subscribeEntries } from "./entry";
import type { InstallationHost } from "./host-signal";
import { restoreStock } from "./side-stock";
import { watchLayouts } from "./workspace-layouts";

// 이전 판의 타일만 가지고 있던 필수 여는 값으로 구분한다.
export const legacyTile = (tab: PluginLayoutTab) => tab.panelId.endsWith("/tabs") && tab.params.at === "side";

const session = globalThis as typeof globalThis & { __ezMovingLaunchers?: Set<string> };
const moving = session.__ezMovingLaunchers ??= new Set<string>();

/** 접힌 칸에서 바로 닫으면 Paseo가 대체 탭을 선택하며 칸을 펼친다. 먼저 본문으로 옮기면 칸의 접힘을 건드리지 않는다. */
export function closeLaunchers(layout: Layout, tabs: readonly PluginLayoutTab[]) {
  const { workspaceId } = layout;
  if (!tabs.length || moving.has(workspaceId)) return [];
  moving.add(workspaceId);
  try {
    const state = layout.get(), panes = new Set(state.panes.map(pane => pane.id));
    const main = state.panes.find(pane => pane.id === state.focusedPaneId);
    const ids: string[] = [];
    let movedToMain = false;
    for (const tab of tabs) {
      if (!state.explorer.visible && tab.paneId && !panes.has(tab.paneId)) {
        if (!main || !tab.locations.includes("workspace")) continue;
        const moved = layout.move(tab.id, { type: "pane", paneId: main.id });
        if (moved.paneId !== main.id) continue;
        movedToMain = true;
      }
      ids.push(tab.id);
    }
    if (movedToMain && main?.activeTabId && layout.get().focusedTabId !== main.activeTabId) layout.focus(main.activeTabId);
    ids.forEach(id => layout.close(id));
    return ids;
  } finally { moving.delete(workspaceId); }
}

export function watchSideLayouts(client: PluginClientContext, options: {
  observe?: (layout: Layout) => void;
  retired?: (tab: PluginLayoutTab) => boolean;
}, owner: InstallationHost) {
  return watchLayouts(client, layout => {
    let updating = false;
    const closing = new Set<string>();

    function sync() {
      if (updating) return;
      updating = true;
      try {
        options.observe?.(layout);
        const tabs = layout.get().tabs;
        closing.forEach(id => { if (!tabs.some(tab => tab.id === id)) closing.delete(id); });
        const hostId = typeof owner === "string" ? owner : owner.read();
        // Wait before closing tabs while an installation may still claim them.
        if (!hostId || entryState("side", hostId, "lookup")) return;
        const old = tabs.filter(tab => !closing.has(tab.id) && (legacyTile(tab) ||
          (tab.panelId.endsWith("/tiles") && tab.params.at === "tiles") || options.retired?.(tab)));
        if (!old.length) return;
        restoreStock(layout);
        closeLaunchers(layout, old).forEach(id => closing.add(id));
      } finally { updating = false; }
    }
    sync();
    const unwatch = layout.subscribe(sync), unsubscribe = subscribeEntries(sync);
    const unbind = typeof owner === "string" ? undefined : owner.subscribe(sync);
    return () => { unbind?.(); unwatch(); unsubscribe(); };
  });
}

// 복사본. 원본은 plugins/kit/side-stock.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { PluginWorkspaceLayout as Layout } from "@getpaseo/plugin/client";
import { side } from "./side-tools";

export const stockPanels = ["paseo/files", "paseo/changes"] as const;

export function restoreStock(layout: Layout) {
  for (const panelId of stockPanels) {
    if (!layout.get().tabs.some(tab => tab.panelId === panelId)) {
      layout.open({ panelId }, { intent: "background", placement: side });
    }
  }
}

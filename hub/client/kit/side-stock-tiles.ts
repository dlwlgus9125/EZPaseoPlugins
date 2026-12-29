// 복사본. 원본은 plugins/kit/side-stock-tiles.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { PluginLayoutTab, PluginWorkspaceLayout as Layout } from "@getpaseo/plugin/client";
import { stockPanels } from "./side-stock";
import { side } from "./side-tools";

const session = globalThis as typeof globalThis & { __ezOpenedStock?: Map<string, Set<string>> };
const openedStock = session.__ezOpenedStock ??= new Map<string, Set<string>>();

export function openStock(layout: Layout, panelId: typeof stockPanels[number]) {
  const { workspaceId } = layout;
  let opened = openedStock.get(workspaceId);
  if (!opened) openedStock.set(workspaceId, opened = new Set());
  opened.add(panelId);
  layout.open({ panelId }, { placement: side });
}

export const resetStockSelection = (workspaceId: string) => { openedStock.delete(workspaceId); };

export function unopenedStock(workspaceId: string, tabs: readonly PluginLayoutTab[]) {
  const opened = openedStock.get(workspaceId);
  opened?.forEach(panelId => { if (!tabs.some(tab => tab.panelId === panelId)) opened.delete(panelId); });
  return tabs.filter(tab => stockPanels.some(panelId => tab.panelId === panelId && !opened?.has(panelId)));
}

import type { PluginWorkspaceLayout as Layout } from "@getpaseo/plugin/client";
import type { DeckRow } from "../shared/deck";

const previous = new WeakMap<Layout, string>();

export function observeConversation(layout: Layout) {
  const state = layout.get();
  const tab = state.tabs.find(tab => tab.id === state.focusedTabId && tab.panelId === "paseo/agent");
  if (typeof tab?.params.agentId === "string") previous.set(layout, tab.params.agentId);
}

export function panelConversation(layout: Layout, saved?: string, requested?: string, visible?: string) {
  return previous.get(layout) ?? saved ?? requested ?? visible;
}

export function openingDeck(decks: DeckRow[], requested?: string | null, saved?: string, last?: string | null) {
  return [requested, saved, last].find(name => decks.some(row => row.name === name)) ?? decks[0]?.name ?? "";
}

// 복사본. 원본은 plugins/kit/active-conversation.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { PluginClientContext, PluginLayoutTab, PluginWorkspaceLayout as Layout, PluginWorkspaceLayoutState as State } from "@getpaseo/plugin/client";
import { watchSideLayouts } from "./side-migration";
import type { InstallationHost } from "./host-signal";

const conversations = new WeakMap<Layout, string>();
const chatId = (tab: PluginLayoutTab | undefined) => typeof tab?.params.agentId === "string" ? tab.params.agentId : undefined;

export function conversation(state: State, last?: string) {
  const chats = state.tabs.filter(tab => tab.panelId === "paseo/agent");
  const front = chats.find(tab => tab.id === state.focusedTabId);
  const remembered = chats.find(tab => chatId(tab) === last);
  const visible = chats.find(tab => state.panes.some(pane => pane.activeTabId === tab.id));
  return chatId(front ?? remembered ?? visible ?? chats[0]);
}

export const currentConversation = (layout: Layout) => conversation(layout.get(), conversations.get(layout));

export function rememberConversation(layout: Layout) {
  const id = currentConversation(layout);
  if (id) conversations.set(layout, id);
}

export function watchConversations(client: PluginClientContext, host: InstallationHost) {
  return watchSideLayouts(client, { observe: rememberConversation }, host);
}

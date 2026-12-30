import { installationHost } from "./client/kit/host-signal";
import { useState } from "react";
import { useWorkspace, type PluginClientContext, type PluginComposerPillItemProps } from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { offerSideTile, useEntryHandled, useSideTile } from "./client/kit/entry";
import { useDecks } from "./client/link";
import { panelParams } from "./shared/rpc";
import { focusTab, side } from "./client/kit/side-tools";
import { watchSideLayouts } from "./client/kit/side-migration";
import { observeConversation } from "./client/conversation";
import { SlidePanel } from "./client/panel";

function Pill({ host, workspaceId, agentId, open }: PluginComposerPillItemProps & { open(): void }) {
  const dir = useWorkspace(workspaceId, item => item.directory);
  const handled = useEntryHandled("slides", host.id), ready = useSideTile("slides", host.id, "after-startup");
  return !handled && ready && dir ? <DeckPill key={JSON.stringify([dir, agentId])} dir={dir} agentId={agentId} open={open} /> : null;
}

function DeckPill({ dir, agentId, open }: { dir: string; agentId: string; open(): void }) {
  const [available, setAvailable] = useState(false);
  useDecks(dir, agentId, ({ decks }) => setAvailable(decks.length > 0));
  return available ? <ComposerPill icon="Presentation" label="EZSlide" onPress={open} /> : null;
}

export default function contribute(client: PluginClientContext) {
  const owner = installationHost(client);
  const panel = client.addWorkspacePanel({ id: "slides", title: "슬라이드", icon: "Presentation", locations: ["workspace", "explorer"], minWidth: 480, params: panelParams, Component: SlidePanel });
  const pill = client.addComposerPillItem({ id: "slides", title: "EZSlide", Component: props =>
    <Pill {...props} open={() => { void client.workspaceLayout(props.workspaceId).open({ panelId: "slides", params: { agentId: props.agentId } }); }} /> });
  const release = offerSideTile("slides", { name: "슬라이드", icon: "Presentation",
    open(workspaceId, agentId) {
      const layout = client.workspaceLayout(workspaceId);
      const open = layout.get().tabs.find(tab => tab.panelId === "ez-slide/slides" && tab.params.agentId === agentId);
      const tabId = open?.id ?? layout.open({ panelId: "slides", params: { agentId } }, { intent: "background", placement: side }).tabId;
      const tab = layout.get().tabs.find(tab => tab.id === tabId);
      if (tab) focusTab(layout, tab);
      layout.explorer.show();
    },
  }, owner);
  const stop = watchSideLayouts(client, { observe: observeConversation }, owner);
  return () => { stop(); release(); owner.close(); pill(); panel(); };
}

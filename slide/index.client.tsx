import { useState } from "react";
import { useWorkspace, type PluginClientContext, type PluginComposerPillItemProps } from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { handleEntries, useEntryHandled } from "./client/kit/entry";
import { useDecks } from "./client/link";
import { panelParams } from "./shared/rpc";
import { SlidePanel } from "./client/panel";

function Pill({ workspaceId, agentId, open }: PluginComposerPillItemProps & { open(): void }) {
  const dir = useWorkspace(workspaceId, item => item.directory);
  return !useEntryHandled("slides") && dir ? <DeckPill key={dir + agentId} dir={dir} open={open} /> : null;
}

function DeckPill({ dir, open }: { dir: string; open(): void }) {
  const [available, setAvailable] = useState(false);
  useDecks(dir, ({ decks }) => setAvailable(decks.length > 0));
  return available ? <ComposerPill icon="Presentation" label="EZSlide" onPress={open} /> : null;
}

export default function contribute(client: PluginClientContext) {
  const panel = client.addWorkspacePanel({ id: "slides", title: "슬라이드", icon: "Presentation", locations: ["workspace", "explorer"], minWidth: 480, params: panelParams, Component: SlidePanel });
  const pill = client.addComposerPillItem({ id: "slides", title: "EZSlide", Component: props =>
    <Pill {...props} open={() => { void client.workspaceLayout(props.workspaceId).open({ panelId: "slides", params: { agentId: props.agentId } }); }} /> });
  const release = handleEntries(["slides-panel"]);
  return () => { release(); pill(); panel(); };
}

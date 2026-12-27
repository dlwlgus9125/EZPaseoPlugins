import type { PluginClientContext } from "@getpaseo/plugin/client";
import { TraitButton } from "./client/button";
import { Guides } from "./client/guide";
import { guideCard } from "./shared/card";

export default function contribute(client: PluginClientContext) {
  client.addComposerItem({ id: "traits", Component: TraitButton });
  client.addTimelineRenderer({ kind: "ez-guide", version: 1, schema: guideCard, Component: Guides });
  return () => {};
}

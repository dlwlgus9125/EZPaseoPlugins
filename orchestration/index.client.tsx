import type { PluginClientContext } from "@getpaseo/plugin/client";
import { DocumentCard } from "./client/card";
import { GuideCard } from "./client/guide";
import { RolesScreen } from "./client/roles";
import { secretaryClient } from "./client/secretary";
import { cardSchema, guideCardSchema } from "./shared/card";

export default function contribute(client: PluginClientContext) {
  client.addTimelineRenderer({ kind: "ez-document", version: 1, schema: cardSchema, Component: DocumentCard });
  client.addTimelineRenderer({ kind: "ez-guide", version: 1, schema: guideCardSchema, Component: GuideCard });
  client.addSettingsScreen({ id: "roles", title: "역할 글", icon: "ScrollText", Component: RolesScreen });
  secretaryClient(client);
  return () => {};
}

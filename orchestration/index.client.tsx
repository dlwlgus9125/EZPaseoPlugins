import type { PluginClientContext } from "@getpaseo/plugin/client";
import { DocumentCard } from "./client/card";
import { ChannelCard } from "./client/channel-card";
import { ConsultationCard } from "./client/consultation-card";
import { GuideCard } from "./client/guide";
import { RolesScreen } from "./client/roles";
import { secretaryClient } from "./client/secretary";
import { cardSchema, guideCardSchema } from "./shared/card";
import { channelCard, CHANNEL_CARD_KIND, consultationCard, CONSULTATION_CARD } from "./shared/record";

export default function contribute(client: PluginClientContext) {
  client.addTimelineRenderer({ kind: "ez-document", version: 1, schema: cardSchema, Component: DocumentCard });
  client.addTimelineRenderer({ kind: "ez-guide", version: 1, schema: guideCardSchema, Component: GuideCard });
  client.addTimelineRenderer({ kind: CHANNEL_CARD_KIND, version: 1, schema: channelCard, Component: ChannelCard });
  client.addTimelineRenderer({ kind: CONSULTATION_CARD, version: 1, schema: consultationCard, Component: ConsultationCard });
  client.addSettingsScreen({ id: "roles", title: "역할 글", icon: "ScrollText", Component: RolesScreen });
  return secretaryClient(client);
}

import type { PluginClientContext, PluginScreenProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { stay } from "./client/leave";
import { HubScreen } from "./client/screen";

const Item = ({ currentScreen, openScreen }: PluginSidebarItemProps) => <SidebarRow icon="Building2" active={currentScreen?.screenId === "main"} onPress={() => openScreen({ screenId: "main" })} />;
export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "main", title: "허브", Component: (props: PluginScreenProps) => <HubScreen {...props} client={client} /> });
  client.addSidebarHeaderItem({ id: "main", title: "허브", Component: Item });
  return stay;
}

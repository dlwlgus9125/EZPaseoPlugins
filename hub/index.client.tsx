import type { PluginClientContext, PluginScreenProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { handleEntries } from "./client/kit/entry";
import { stay } from "./client/leave";
import { SidebarCount } from "./client/panel";
import { goSecretary } from "./client/place";
import { HubScreen } from "./client/screen";
import { watchSideLayouts } from "./client/kit/side-migration";

const Item = ({ currentScreen, openScreen, theme }: PluginSidebarItemProps) => <SidebarRow icon="Building2" active={currentScreen?.screenId === "main"}
  onPress={() => goSecretary(openScreen)} trailing={<SidebarCount theme={theme} />} />;
export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "main", title: "허브", Component: (props: PluginScreenProps) => <HubScreen {...props} client={client} /> });
  client.addSidebarHeaderItem({ id: "main", title: "허브", Component: Item });
  const release = handleEntries(["graph", "slides", "day", "secretary"]);
  const stop = watchSideLayouts(client, {
    retired: tab => tab.panelId === "ez-hub/tabs" || tab.panelId === "ez-tabs/tiles",
  });
  return () => { stop(); release(); stay(); };
}

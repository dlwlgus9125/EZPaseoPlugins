import { installationHost } from "./client/kit/host-signal";
import type { PluginClientContext, PluginScreenProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { handleEntries } from "./client/kit/entry";
import { stay } from "./client/leave";
import { SidebarCount } from "./client/panel";
import { goSecretary } from "./client/place";
import { HubScreen } from "./client/screen";
import { offerHub } from "./client/hosts";
import { watchSideLayouts } from "./client/kit/side-migration";

const Item = ({ currentScreen, openScreen, theme, host }: PluginSidebarItemProps) => <SidebarRow icon="Building2" active={currentScreen?.screenId === "main"}
  onPress={() => goSecretary(openScreen, host.id, !currentScreen)} trailing={<SidebarCount theme={theme} />} />;
export default function contribute(client: PluginClientContext) {
  const owner = installationHost(client);
  const release = handleEntries(["graph", "slides", "day", "secretary"], owner);
  client.addScreen({ id: "main", title: "허브", Component: (props: PluginScreenProps) => <HubScreen key={props.host.id} {...props} client={client} /> });
  const stopOffering = offerHub(owner, client);
  client.addSidebarHeaderItem({ id: "main", title: "허브", Component: Item });
  const stop = watchSideLayouts(client, {
    retired: tab => tab.panelId === "ez-hub/tabs" || tab.panelId === "ez-tabs/tiles",
  }, owner);
  return () => { stopOffering(); stop(); release(); owner.close(); stay(); };
}

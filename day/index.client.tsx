import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { DayScreen } from "./client/page";
import { DaySettings } from "./client/settings";
import { wakeRpc } from "./shared/rpc";

const Item = ({ currentScreen, openScreen }: PluginSidebarItemProps) => <SidebarRow icon="Sun" active={currentScreen?.screenId === "main"} onPress={() => openScreen({ screenId: "main" })} />;
export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "main", title: "내 하루", Component: DayScreen });
  client.addSidebarHeaderItem({ id: "main", title: "내 하루", Component: Item });
  client.addSettingsScreen({ id: "brief", title: "아침 브리핑", icon: "Sun", Component: DaySettings });
  void client.rpc(wakeRpc, {}).catch(error => console.warn("내 하루 깨우기", error));
  return () => {};
}

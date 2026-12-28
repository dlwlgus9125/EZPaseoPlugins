import type { PluginClientContext, PluginScreenProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { handleEntries } from "./client/kit/entry";
import { stay } from "./client/leave";
import { SidebarCount } from "./client/panel";
import { goSecretary } from "./client/place";
import { HubScreen } from "./client/screen";
import { sideParams, SideKeeper, TabTiles, keepTiles } from "./client/tabs";

const Item = ({ currentScreen, openScreen, theme }: PluginSidebarItemProps) => <SidebarRow icon="Building2" active={currentScreen?.screenId === "main"}
  onPress={() => goSecretary(openScreen)} trailing={<SidebarCount theme={theme} />} />;
export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "main", title: "허브", Component: (props: PluginScreenProps) => <HubScreen {...props} client={client} /> });
  client.addSidebarHeaderItem({ id: "main", title: "허브", Component: Item });
  client.addComposerPillItem({ id: "tabs", title: "탭", Component: props => <SideKeeper {...props} client={client} /> });
  client.addWorkspacePanel({ id: "tabs", title: "탭", icon: "PanelsTopLeft", locations: ["workspace", "explorer"], params: sideParams,
    Component: props => <TabTiles {...props} client={client} /> });
  const release = handleEntries(["graph", "slides", "day", "secretary"]);
  // 패널은 이 함수가 끝난 뒤에 등록된다.
  let off = () => {};
  const start = setTimeout(() => { off = keepTiles(client); }, 0);
  return () => { clearTimeout(start); off(); release(); stay(); };
}

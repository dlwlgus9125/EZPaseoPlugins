import { installationHost } from "./client/kit/host-signal";
import type { PluginClientContext, PluginScreenProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { offerPages, useEntryHandled, usePage, type Page } from "./client/kit/entry";
import { OwnClient } from "./client/kit/own-client";
import { DayPage } from "./client/page";
import { DaySettings } from "./client/settings";
import { wakeRpc } from "./shared/rpc";

function Item({ currentScreen, openScreen, host }: PluginSidebarItemProps) {
  const handled = useEntryHandled("day", host.id), ready = usePage("day", host.id, "after-startup");
  return handled || !ready ? null : <SidebarRow icon="Sun" active={currentScreen?.screenId === "main"} onPress={() => openScreen({ screenId: "main" })} />;
}
export default function contribute(client: PluginClientContext) {
  const Inside: Page = props => <OwnClient value={client}><DayPage {...props} /></OwnClient>;
  client.addScreen({ id: "main", title: "내 하루", Component: ({ theme, layout, params }: PluginScreenProps) => <OwnClient value={client}><DayPage theme={theme} compact={layout.compact} list={params.list} /></OwnClient> });
  client.addSidebarHeaderItem({ id: "main", title: "내 하루", Component: Item });
  client.addSettingsScreen({ id: "brief", title: "아침 브리핑", icon: "Sun", Component: DaySettings });
  void client.rpc(wakeRpc, {}).catch(error => console.warn("내 하루 깨우기", error));
  const owner = installationHost(client), release = offerPages({ day: Inside }, owner);
  return () => { release(); owner.close(); };
}

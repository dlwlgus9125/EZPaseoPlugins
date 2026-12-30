// 사이드바의 비서 한 줄과 비서 화면을 등록한다.
import { installationHost } from "../kit/host-signal";
import type { PluginClientContext, PluginScreenProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { watchHandoff } from "../../shared/rpc";
import { offerPages, offerSecretaryServer, useEntryHandled, usePage, type Page } from "../kit/entry";
import { OwnClient } from "../kit/own-client";
import { SecretaryLists, SecretaryScreen } from "./screen";

function Item({ currentScreen, openScreen, host }: PluginSidebarItemProps) {
  const handled = useEntryHandled("secretary", host.id), ready = usePage("care-memory", host.id, "after-startup");
  return handled || !ready ? null : <SidebarRow icon="UserRound" active={currentScreen?.screenId === "main"} onPress={() => openScreen({ screenId: "main" })} />;
}
export function secretaryClient(client: PluginClientContext) {
  client.addScreen({ id: "main", title: "비서", Component: (props: PluginScreenProps) => <OwnClient value={client}><SecretaryScreen {...props} /></OwnClient> });
  client.addSidebarHeaderItem({ id: "main", title: "비서", Component: Item });
  client.subscribe(watchHandoff, {}, () => {}).ready.catch(error => console.warn("넘기기 지켜보기", error));
  const Lists: Page = props => <OwnClient value={client}><SecretaryLists {...props} /></OwnClient>;
  const owner = installationHost(client), release = offerPages({ "care-memory": Lists }, owner);
  const releaseServer = offerSecretaryServer(owner, client);
  return () => { releaseServer(); release(); owner.close(); };
}

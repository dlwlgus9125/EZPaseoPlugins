// 사이드바의 비서 한 줄과 비서 화면을 등록한다.
import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { watchHandoff } from "../../shared/rpc";
import { SecretaryScreen } from "./screen";

const Item = ({ currentScreen, openScreen }: PluginSidebarItemProps) => <SidebarRow icon="UserRound" active={currentScreen?.screenId === "main"} onPress={() => openScreen({ screenId: "main" })} />;
export function secretaryClient(client: PluginClientContext): void {
  client.addScreen({ id: "main", title: "비서", Component: SecretaryScreen });
  client.addSidebarHeaderItem({ id: "main", title: "비서", Component: Item });
  client.subscribe(watchHandoff, {}, () => {}).ready.catch(error => console.warn("넘기기 지켜보기", error));
}

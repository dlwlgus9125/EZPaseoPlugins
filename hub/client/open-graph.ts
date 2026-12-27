// 다른 플러그인의 화면을 여는 단 한 곳. 그래프가 켜져 있지 않으면 단추를 그리지 않는다.
import { useEffect, useState } from "react";
import { usePaseo, type PluginClientContext, type PluginScreenProps } from "@getpaseo/plugin/client";
import type { Agent } from "../shared/record";

const ID = "ez-graph";
/** 그래프가 켜져 있는가. again이 바뀌면 다시 묻는다. */
export function useGraph(again: unknown): boolean {
  const paseo = usePaseo(), [on, setOn] = useState(false);
  useEffect(() => { let alive = true; void paseo.config.get().then(({ config }) => { const { pluginsEnabled, plugins } = config as { pluginsEnabled?: boolean; plugins?: Record<string, { enabled?: boolean }> }; if (alive) setOn(pluginsEnabled !== false && !!plugins?.[ID] && plugins[ID].enabled !== false); }, () => {}); return () => { alive = false; }; }, [paseo, again]);
  return on;
}
/** 그 대화의 워크스페이스에 그래프 탭을 열고 그리로 간다. */
export function openGraph(client: Pick<PluginClientContext, "workspaceLayout">, navigation: PluginScreenProps["navigation"], agent: Agent) {
  if (!agent.workspaceId) return;
  client.workspaceLayout(agent.workspaceId).open({ panelId: `${ID}/graph`, params: { agentId: agent.id } });
  navigation?.openWorkspace({ workspaceId: agent.workspaceId });
}

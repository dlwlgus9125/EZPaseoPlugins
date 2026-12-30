// 그래프가 화면에 더하는 것: 입력창 위 단추, 그 단추가 여는 탭, 노드 사이를 옮겨 다니는 방향키.
import { installationHost } from "./client/kit/host-signal";
import { useEffect } from "react";
import { useAgent, type PluginClientContext } from "@getpaseo/plugin/client";
import { z } from "zod";
import { WorkspaceGraph } from "./client/workspace";
import { GraphPill } from "./client/pill";
import { offerSideTile, useEntryHandled, useSideTile } from "./client/kit/entry";
import { hasDelegatedWork, openGraphEarly } from "./client/early";
import { focusTab, side } from "./client/kit/side-tools";
import { watchConversations } from "./client/kit/active-conversation";
import { directionKeys } from "./client/viewer";

export default function contribute(client: PluginClientContext) {
  const owner = installationHost(client);
  function Early({ hostId, workspaceId, agentId }: { hostId: string; workspaceId: string; agentId: string }) {
    const ready = useAgent(agentId, agent => hasDelegatedWork(agent.metadata["ez.work"]));
    useEffect(() => {
      if (!ready) return;
      try {
        openGraphEarly(`${hostId}/${workspaceId}/${agentId}`, ready, true, () => {
          const layout = client.workspaceLayout(workspaceId);
          if (!layout.get().tabs.some(tab => tab.panelId === "ez-graph/graph")) {
            layout.open({ panelId: "graph", params: { agentId } }, { intent: "background", placement: side });
          }
        });
      } catch (error) { console.warn("그래프 미리 열기", error); }
    }, [ready, hostId, workspaceId, agentId]);
    return null;
  }
  function Entry({ hostId, workspaceId, agentId }: { hostId: string; workspaceId: string; agentId: string }) {
    const side = useEntryHandled("side", hostId), ready = useSideTile("graph", hostId, side ? undefined : "after-startup");
    return !ready ? null : side ? <Early hostId={hostId} workspaceId={workspaceId} agentId={agentId} /> :
      <GraphPill hostId={hostId} agentId={agentId} open={() => client.workspaceLayout(workspaceId).open({ panelId: "graph", params: { agentId } })} />;
  }

  client.addWorkspacePanel({ id: "graph", title: "그래프", icon: "Workflow", locations: ["workspace", "explorer"], minWidth: 480,
    params: z.object({ agentId: z.string().optional() }), Component: WorkspaceGraph });
  client.addComposerPillItem({ id: "graph", title: "그래프", Component: ({ host, workspaceId, agentId }) =>
    <Entry hostId={host.id} workspaceId={workspaceId} agentId={agentId} /> });
  for (const { id, title, key, scope } of directionKeys) { client.addAction({ id, title, context: "global" }); client.addKeybinding({ action: id, combo: key, when: { scope } }); }
  const release = offerSideTile("graph", { name: "그래프", icon: "Workflow", Early,
    open(workspaceId, agentId) {
      const layout = client.workspaceLayout(workspaceId);
      const { tabId } = layout.open({ panelId: "graph", params: { agentId } }, { intent: "background", placement: side });
      const tab = layout.get().tabs.find(tab => tab.id === tabId);
      if (tab) focusTab(layout, tab);
      layout.explorer.show();
    },
  }, owner);
  const stop = watchConversations(client, owner);
  return () => { stop(); release(); owner.close(); };
}

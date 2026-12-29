// 그래프가 화면에 더하는 것: 입력창 위 단추, 그 단추가 여는 탭, 노드 사이를 옮겨 다니는 방향키.
import { useEffect } from "react";
import { useAgent, type PluginClientContext } from "@getpaseo/plugin/client";
import { z } from "zod";
import { WorkspaceGraph } from "./client/workspace";
import { GraphPill } from "./client/pill";
import { offerSideTile, useEntryHandled } from "./client/kit/entry";
import { hasDelegatedWork, openGraphEarly } from "./client/early";
import { focusTab, side } from "./client/kit/side-tools";
import { watchConversations } from "./client/kit/active-conversation";
import { directionKeys } from "./client/viewer";

export default function contribute(client: PluginClientContext) {
  function Early({ workspaceId, agentId }: { workspaceId: string; agentId: string }) {
    const ready = useAgent(agentId, agent => hasDelegatedWork(agent.metadata["ez.work"]));
    useEffect(() => {
      if (!ready) return;
      try {
        openGraphEarly(`${workspaceId}/${agentId}`, ready, true, () => {
          const layout = client.workspaceLayout(workspaceId);
          if (!layout.get().tabs.some(tab => tab.panelId === "ez-graph/graph")) {
            layout.open({ panelId: "graph", params: { agentId } }, { intent: "background", placement: side });
          }
        });
      } catch (error) { console.warn("그래프 미리 열기", error); }
    }, [ready, workspaceId, agentId]);
    return null;
  }
  function Entry({ workspaceId, agentId }: { workspaceId: string; agentId: string }) {
    return useEntryHandled("side") ? <Early workspaceId={workspaceId} agentId={agentId} /> :
      <GraphPill agentId={agentId} open={() => client.workspaceLayout(workspaceId).open({ panelId: "graph", params: { agentId } })} />;
  }

  client.addWorkspacePanel({ id: "graph", title: "그래프", icon: "Workflow", locations: ["workspace", "explorer"], minWidth: 480,
    params: z.object({ agentId: z.string().optional() }), Component: WorkspaceGraph });
  client.addComposerPillItem({ id: "graph", title: "그래프", Component: ({ workspaceId, agentId }) =>
    <Entry workspaceId={workspaceId} agentId={agentId} /> });
  for (const { id, title, key, scope } of directionKeys) { client.addAction({ id, title, context: "global" }); client.addKeybinding({ action: id, combo: key, when: { scope } }); }
  const release = offerSideTile("graph", { name: "그래프", icon: "Workflow", Early,
    open(workspaceId, agentId) {
      const layout = client.workspaceLayout(workspaceId);
      const { tabId } = layout.open({ panelId: "graph", params: { agentId } }, { intent: "background", placement: side });
      const tab = layout.get().tabs.find(tab => tab.id === tabId);
      if (tab) focusTab(layout, tab);
      layout.explorer.show();
    },
  });
  const stop = watchConversations(client);
  return () => { stop(); release(); };
}

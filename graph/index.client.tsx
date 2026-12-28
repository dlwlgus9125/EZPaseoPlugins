// 그래프가 화면에 더하는 것: 입력창 위 단추, 그 단추가 여는 탭, 노드 사이를 옮겨 다니는 방향키.
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { z } from "zod";
import { WorkspaceGraph } from "./client/workspace";
import { GraphPill } from "./client/pill";
import { handleEntries } from "./client/kit/entry";
import { directionKeys } from "./client/viewer";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({ id: "graph", title: "그래프", icon: "Workflow", locations: ["workspace", "explorer"], minWidth: 480,
    params: z.object({ agentId: z.string().optional() }), Component: WorkspaceGraph });
  client.addComposerPillItem({ id: "graph", title: "그래프", Component: ({ workspaceId, agentId }) =>
    <GraphPill agentId={agentId} open={() => {
      client.workspaceLayout(workspaceId).open({ panelId: "graph", params: { agentId } });
    }} /> });
  for (const { id, title, key, scope } of directionKeys) { client.addAction({ id, title, context: "global" }); client.addKeybinding({ action: id, combo: key, when: { scope } }); }
  return handleEntries(["graph-panel"]);
}

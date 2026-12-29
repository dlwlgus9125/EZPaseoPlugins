// 새 탭은 일감을 맡긴 대화 하나를 골라 탭에 남긴다.
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { usePaseo, useWorkspaceLayout, type PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { Loading } from "@getpaseo/plugin/client/ui";
import { readAgent, type Agent } from "../shared/record";
import { goBack, useBack } from "./kit/back";
import { FailureLine } from "./kit/failure-line";
import { currentConversation } from "./kit/active-conversation";
import { space, type } from "./kit/style";
import { GraphPanel } from "./page";

type Props = PluginWorkspacePanelProps<{ agentId?: string }>;

export function chooseConversation(agents: readonly Agent[]) {
  const parents = new Set(agents.map(agent => agent.parent));
  return agents.filter(agent => !agent.parent && !agent.archived && agent.role !== "secretary" &&
    (parents.has(agent.id) || agent.work?.items.some(item => item.agentId)))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))[0]?.id ?? "";
}

export function WorkspaceGraph(props: Props) {
  const agentId = props.params.agentId;
  return agentId ? <GraphPanel {...props} params={{ agentId }} /> : <AutoGraph key={props.tab.id} {...props} />;
}

function AutoGraph(props: Props) {
  const { workspaceId, tab, theme } = props, paseo = usePaseo();
  const saved = (tab.state as { autoAgent?: string } | undefined)?.autoAgent;
  const layout = useWorkspaceLayout(workspaceId);
  const [selected, select] = useState(saved), [problem, setProblem] = useState<string>();
  useEffect(() => {
    if (selected !== undefined) return;
    const chat = currentConversation(layout);
    if (chat) {
      tab.setState({ ...tabFields(tab.state), autoAgent: chat });
      select(chat);
      return;
    }
    let alive = true;
    void (async () => {
      const agents: Agent[] = [];
      let cursor: string | undefined;
      do {
        const page = await paseo.agents.list({ filter: { includeArchived: true, includeBackground: true }, page: { limit: 200, ...(cursor ? { cursor } : {}) } });
        for (const entry of page.entries) {
          if (entry.agent.workspaceId === workspaceId && !entry.agent.background) agents.push(readAgent(entry));
        }
        cursor = page.pageInfo?.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
      } while (cursor && alive);
      if (!alive) return;
      const id = chooseConversation(agents);
      tab.setState({ ...tabFields(tab.state), autoAgent: id });
      select(id);
    })().catch(error => { if (alive) setProblem(String(error)); });
    return () => { alive = false; };
  }, [layout, paseo, selected, workspaceId, tab.id]);
  if (selected) {
    const own = { ...tab, setState: (value: Parameters<typeof tab.setState>[0]) =>
      tab.setState({ ...tabFields(value), autoAgent: selected }) };
    return <GraphPanel {...props} tab={own} params={{ agentId: selected }} />;
  }
  return <Blank theme={theme} workspaceId={workspaceId} loading={selected === undefined} problem={problem} />;
}

const tabFields = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value : {};

// 대화 번호로 열었을 때와 같은 빈 자리다.
function Blank({ theme, workspaceId, loading, problem }: Pick<Props, "theme" | "workspaceId"> & { loading: boolean; problem?: string }) {
  useBack(() => goBack(workspaceId));
  return <View testID={problem ? "graph-auto-error" : loading ? "graph-auto-loading" : "graph-auto-empty"}
    style={{ flex: 1, padding: space[24], justifyContent: "center", alignItems: "center" }}>
    {problem ? <FailureLine theme={theme} compact text={`대화 목록을 읽지 못했습니다. ${problem}`} /> :
      loading ? <Loading /> : <Text style={{ ...type.body, color: theme.colors.foregroundMuted }}>대화를 찾을 수 없습니다.</Text>}
  </View>;
}

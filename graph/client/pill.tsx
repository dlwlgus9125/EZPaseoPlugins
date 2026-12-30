// 입력창 위의 단추. 맡기거나 맡은 일이 있는 대화에만 보인다. 모든 대화에 붙는 것이라 대화 목록을 통째로 읽지 않는다.
import { useAgent, useAgents, usePaseo, type PluginComposerPillItemProps } from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { useEntryHandled } from "./kit/entry";

type Props = Pick<PluginComposerPillItemProps, "agentId"> & { hostId: string; open(): void };

export function GraphPill(props: Props) {
  return useEntryHandled("graph", props.hostId) ? null : <AvailablePill {...props} />;
}

function AvailablePill({ agentId, open }: Props) {
  const paseo = usePaseo(), own = useAgent(agentId, agent => agent.metadata["ez.role"] === "secretary" ? "none" : agent.parentAgentId || agent.metadata["ez.work"] ? "some" : "ask"), called = useAgents({ where: agent => agent.parentAgentId === agentId }).length > 0, [past, setPast] = useState(false);
  // 부른 대화가 모두 보관되었을 수 있다. 하나라도 있는지만 묻는다.
  useEffect(() => { if (own !== "ask" || past) return; if (called) { setPast(true); return; } let alive = true; paseo.agents.list({ filter: { includeArchived: true, labels: { "paseo.parent-agent-id": agentId } }, page: { limit: 1 } }).then(page => { if (alive && page.entries.length) setPast(true); }, () => {}); return () => { alive = false; }; }, [paseo, agentId, own, called, past]);
  return own === "some" || own === "ask" && (called || past) ? <ComposerPill icon="Workflow" label="그래프" onPress={open} /> : null;
}

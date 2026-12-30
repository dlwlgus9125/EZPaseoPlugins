// 대화 안의 문서 카드. 원문과 답은 대화의 기록에서 읽고, 누르면 기록과 대화에 답한다. 모양은 kit/doc.tsx.
import { useContext, useEffect, useRef, useState } from "react";
import { useAgent, usePaseo, useRpc, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Beside, Detail } from "./kit/detail";
import { DocCard } from "./kit/doc";
import { answerDoc, planAnswerRpc, readDocs, roleName, type Choice, type Entry, type Role } from "../shared/record";

/** 이 카드의 문서. 앱이 주는 대화 정보에는 사용자의 마지막 글이 온 때가 없어서, 답을 기다리는 동안 대화가 움직일 때마다 그것만 따로 읽는다. 아직 모르면 null. */
function useDoc(agentId: string, id: string) {
  const paseo = usePaseo(), agent = useAgent(agentId, agent => agent) as unknown as Entry["agent"] | null, [last, setLast] = useState<{ at?: string | null } | null>(null);
  const doc = agent ? readDocs({ agent: { ...agent, lastUserMessageAt: last?.at } }).find(doc => doc.id === id) : undefined, waiting = !!doc && !doc.answer;
  useEffect(() => { if (!waiting) return; let alive = true; paseo.agents.ref(agentId).refresh().then(found => { if (alive) setLast({ at: (found?.agent as Entry["agent"] | undefined)?.lastUserMessageAt }); }, () => { if (alive) setLast(before => before ?? {}); }); return () => { alive = false; }; }, [paseo, agentId, waiting, agent?.status]);
  return !agent || !doc || waiting && !last ? null : { doc, from: roleName[agent.metadata?.["ez.role"] as Role] ?? "" };
}

export function DocumentCard({ agentId, item, theme }: PluginTimelineItemProps<{ doc: string }>) {
  const paseo = usePaseo(), server = useRpc(planAnswerRpc), detail = useContext(Detail), beside = useContext(Beside), hit = useDoc(agentId, item.data.doc), going = useRef(false), [sending, setSending] = useState(false); if (!hit) return null;
  const { doc, from } = hit;
  // 연달아 눌러도 한 번만 보낸다. 다 보낼 때까지는 답하기 전 모습으로 둔다. 그래야 보내지 못했을 때 적은 글과 까닭이 그 자리에 남는다.
  const answer = async (pick: Choice) => { if (going.current) return; going.current = true; setSending(true); try { await answerDoc(paseo.agents.ref(agentId), doc, pick, undefined, server); } finally { going.current = false; setSending(false); } };
  return <DocCard theme={theme} doc={sending ? { ...doc, answer: undefined } : doc} from={from} onAnswer={answer} onDetail={detail ? () => detail(agentId, doc.id) : undefined} beside={beside === `${agentId} ${doc.id}`} />;
}

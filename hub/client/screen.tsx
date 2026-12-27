// 허브 화면. 대화 목록 하나를 읽어 틀, 링, 목록, 비서 대화, 오른쪽 칸에 나눠 준다.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useHosts, usePaseo, useRpc, type PluginClientContext, type PluginScreenProps } from "@getpaseo/plugin/client";
import { AgentChat } from "@getpaseo/plugin/client/ui";
import { answerDoc, openSecretary, roleName, rootOf, secretaryOf, type Choice, type Doc } from "../shared/record";
import { secretaryHomeRpc } from "../shared/rpc";
import { Home } from "./home";
import { Inbox } from "./inbox";
import { useBack } from "./kit/back";
import { Detail } from "./kit/detail";
import { DocSheet } from "./kit/doc";
import { FailureLine } from "./kit/failure-line";
import { space } from "./kit/style";
import { useWorld } from "./kit/use-world";
import { forget, leaveTo, passOver, stay } from "./leave";
import { History, Menu } from "./menu";
import { projectsOf, ringOf, ringWord, runningOf, secretariesOf, spoke, stamp, waitingOf } from "./model";
import { openGraph, useGraph } from "./open-graph";
import { Projects, Tiles, type Panel } from "./panel";
import { Ring } from "./ring/ring";
import { Shell } from "./shell";
import { ConversationBar } from "./waiting";

/** 멈춘 업무와 지난 시간은 아무 갱신이 없어도 바뀐다. */
function useNow() { const [now, setNow] = useState(Date.now); useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []); return now; }

/** 답할 수 있는 문서 창. 다 보낼 때까지는 답하기 전 모습으로 둔다. 그래야 보내지 못했을 때 적은 글과 까닭이 그 자리에 남는다. 취소된 기록은 목록에 조금 늦게 오므로, 실패한 때까지의 답은 그 뒤에도 보지 않는다. */
function AnswerSheet({ doc, onAnswer, ...rest }: Parameters<typeof DocSheet>[0]) {
  const going = useRef(false), [hidden, setHidden] = useState(0);
  const answer = async (pick: Choice) => { if (going.current) return; going.current = true; setHidden(Infinity); try { await onAnswer(pick); } catch (error) { setHidden(Date.now()); throw error; } finally { going.current = false; } };
  return <DocSheet {...rest} doc={doc.answer && Date.parse(doc.answer.at) <= hidden ? { ...doc, answer: undefined } : doc} onAnswer={answer} />;
}

/** 다른 화면에 다녀오면 Paseo가 이 화면을 새로 만든다. 보던 대화와 오른쪽 칸을 그대로 두려고 화면 밖에 적어 둔다. */
const place: { talk: string | null; panel: Panel | null } = { talk: null, panel: null };

export function HubScreen({ theme, host, layout, navigation, client }: PluginScreenProps & { client: PluginClientContext }) {
  const { world, failed } = useWorld(), paseo = usePaseo(), home = useRpc(secretaryHomeRpc), { compact } = layout, tick = useNow(), now = Math.max(tick, world?.t ?? 0), status = useHosts().find(one => one.serverId === host.id)?.status;
  const [talk, setTalk] = useState(place.talk), [doc, setDoc] = useState<{ agentId: string; id: string } | null>(null), [panel, setPanel] = useState(place.panel), [menu, setMenu] = useState<"menu" | "history" | null>(null), [top, setTop] = useState(true);
  useEffect(() => { Object.assign(place, { talk, panel }); }, [talk, panel]);
  const waiting = useMemo(() => world ? waitingOf(world) : [], [world]), running = useMemo(() => world ? runningOf(world, waiting, now) : [], [world, waiting, now]), projects = useMemo(() => world ? projectsOf(world, waiting) : [], [world, waiting]);

  // 비서 대화. 없으면 하나를 연다. 새로 연 것은 목록에 오기 전에도 바로 보인다.
  const [made, setMade] = useState<string | null>(null), [trouble, setTrouble] = useState<string | null>(null), found = world && secretaryOf(world), secretary = (made && !world?.by[made] ? made : found?.id) ?? null;
  const openOne = useCallback(async (fresh = false) => { setTrouble(null); try { const { cwd } = await home({}); setMade(await openSecretary(paseo as any, cwd, fresh)); } catch (error) { setTrouble(String((error as Error)?.message ?? error)); } }, [home, paseo]);
  useEffect(() => { if (made && world?.by[made]) setMade(null); }, [made, world]);
  const opening = useRef(false); useEffect(() => { if (!world || secretary || trouble || opening.current) return; opening.current = true; void openOne().finally(() => { opening.current = false; }); }, [world, secretary, trouble, openOne]);

  const peer = talk && talk !== secretary ? world?.by[talk] : undefined, sheet: Doc | undefined = doc && world ? world.docs.find(one => one.id === doc.id && one.agentId === doc.agentId) : undefined, graph = useGraph(`${panel} ${talk}`);
  const open = (id: string | null) => { setTalk(id === secretary ? null : id); setDoc(null); if (compact) setPanel(null); };
  const openDoc = (agentId: string, id?: string) => { if (!id) return open(agentId); setTalk(agentId === secretary ? null : agentId); setDoc({ agentId, id }); };
  const answer = async (one: Doc, pick: Choice) => { await answerDoc(paseo.agents.ref(one.agentId) as any, one, pick); setDoc(now => now?.id === one.id && now.agentId === one.agentId ? null : now); if (compact) setPanel(null); };
  const toGraph = (id: string) => { try { openGraph(client, navigation, world!.by[id]!); leaveTo(client, world!.by[id]!.workspaceId); } catch (error) { console.warn("그래프 열기", error); } };
  const fresh = () => { open(null); if (found && !found.lastUserAt) return; void openOne(true); }; // 아직 아무 말도 하지 않은 대화가 있으면 그것이 새 대화다

  useEffect(() => { stay(); return forget; }, []);
  useBack(() => { if (menu) setMenu(null); else if (panel) setPanel(null); else if (peer) open(null); else return passOver(); return true; });

  const kind = ringOf({ host: status, world, failed: !!failed, noSecretary: !!trouble && !secretary, waiting: waiting.length }), onRing = () => { if (!secretary && trouble) void openOne(); open(waiting[0]?.agentId ?? null); };
  const ringLabel = `비서 상태 ${ringWord[kind]}. ${waiting.length ? `답을 기다리는 대화 ${waiting.length}건. 누르면 답을 기다리는 대화를 엽니다` : "누르면 비서 대화로 갑니다"}`;
  const chat = (id: string, shown: boolean) => <View key={"chat:" + id} style={{ flex: 1, minHeight: 0, display: shown ? "flex" : "none" }}><Detail.Provider value={openDoc}><AgentChat agentId={id} /></Detail.Provider></View>;
  return <View style={{ flex: 1 }}>
    <Shell theme={theme} compact={compact} panel={panel} onPanel={next => { setPanel(next); setDoc(null); }} onMenu={() => setMenu("menu")}
      ring={!top || compact && panel ? <Ring small theme={theme} kind={kind} waiting={waiting.length} size={48} accessibilityLabel={ringLabel} onPress={onRing} /> : null}
      page={!world ? null : panel === "tiles" ? <Tiles theme={theme} waiting={waiting.length} onOpen={setPanel} /> : panel === "inbox" ? <Inbox theme={theme} compact={compact} world={world} waiting={waiting} now={now} onOpen={openDoc} />
        : panel === "projects" ? <Projects theme={theme} rows={projects} now={now} onDoc={openDoc} onChat={open} onGraph={graph ? toGraph : undefined} /> : null}
      sheet={sheet && world ? <AnswerSheet key={sheet.agentId + sheet.id} theme={theme} compact={compact} doc={sheet} from={roleName[world.by[sheet.agentId]!.role ?? "lead"]} onClose={() => setDoc(null)} onAnswer={pick => answer(sheet, pick)} /> : null}>
      <Home theme={theme} compact={compact} ring={kind} ringLabel={ringLabel} onRing={onRing} waiting={waiting} running={running} selectedId={peer?.id ?? null} peer={!!peer} onOpen={open} onTop={setTop}>
        {failed || trouble ? <View style={{ padding: space[12] }}><FailureLine theme={theme} compact={compact} text={trouble ?? "대화 목록을 읽지 못했습니다."} action={trouble ? { label: "다시 시도", onPress: () => void openOne() } : undefined} /></View> : null}
        {peer && <ConversationBar key={peer.id} theme={theme} title={[peer.role && roleName[peer.role], peer.role === "secretary" ? stamp(spoke(peer), now) : peer.parent || !peer.role ? peer.title : peer.project].filter(Boolean).join(" · ")} onSecretary={() => open(null)}
          onGraph={graph && peer.role !== "secretary" && world!.by[rootOf(world!, peer.id)]!.work ? () => toGraph(peer.id) : undefined} onOpenWorkspace={navigation ? () => { navigation.openAgent({ agentId: peer.id }); leaveTo(client, peer.workspaceId); } : undefined} />}
        {/* 비서 대화는 숨기기만 한다. 쓰던 글과 읽던 자리가 남는다. */}
        {secretary && chat(secretary, !peer)}{peer && chat(peer.id, true)}
      </Home>
    </Shell>
    {menu === "menu" && <Menu theme={theme} compact={compact} onNew={fresh} onList={() => setMenu("history")} onClose={() => setMenu(null)} />}
    {menu === "history" && world && <History theme={theme} compact={compact} rows={secretariesOf(world)} current={secretary} selected={peer?.id ?? null} now={now} onOpen={open} onClose={() => setMenu(null)} />}
  </View>;
}

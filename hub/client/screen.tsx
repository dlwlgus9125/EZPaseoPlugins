// 허브 화면. 대화 목록 하나를 읽어 틀, 링, 목록, 비서 대화, 오른쪽 칸에 나눠 준다.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useActionScope, useHosts, usePaseo, useRpc, type PluginClientContext, type PluginScreenProps } from "@getpaseo/plugin/client";
import { AgentChat, ScrollView } from "@getpaseo/plugin/client/ui";
import { answerDoc, openSecretary, roleName, secretaryOf, type Choice, type Doc } from "../shared/record";
import { secretaryHomeRpc } from "../shared/rpc";
import { Home } from "./home";
import { Inbox } from "./inbox";
import { useHubNavigation } from "./hub-navigation";
import { HostTabs, useHubRows } from "./hosts";
import type { OpenHub } from "./host-rows";
import { useBack } from "./kit/back";
import { Detail } from "./kit/detail";
import { DocSheet } from "./kit/doc";
import { FailureLine } from "./kit/failure-line";
import { useSideTile } from "./kit/entry";
import { space } from "./kit/style";
import { useWorld } from "./kit/use-world";
import { useVoiceSeat } from "./kit/voice";
import { forget, leaveTo, passOver, stay } from "./leave";
import { History } from "./menu";
import { projectsOf, ringOf, ringWord, runningOf, secretariesOf, spoke, stamp, waitingOf } from "./model";
import { EarlyGraph, EmbeddedTiles, openGraph } from "./tabs";
import { OwnPage, Projects, Tiles, type Panel } from "./panel";
import { compactPlaces, hostPlace, hubInFront, place, pop, push, type At } from "./place";
import { Ring } from "./ring/ring";
import { Shell } from "./shell";
import { ToSecretary } from "./waiting";

/** 멈춘 업무와 지난 시간은 아무 갱신이 없어도 바뀐다. */
function useNow() { const [now, setNow] = useState(Date.now); useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []); return now; }

/** 답할 수 있는 문서 창. 다 보낼 때까지는 답하기 전 모습으로 둔다. 그래야 보내지 못했을 때 적은 글과 까닭이 그 자리에 남는다. 취소된 기록은 목록에 조금 늦게 오므로, 실패한 때까지의 답은 그 뒤에도 보지 않는다. */
function AnswerSheet({ doc, onAnswer, ...rest }: Parameters<typeof DocSheet>[0]) {
  const going = useRef(false), [hidden, setHidden] = useState(0);
  const answer = async (pick: Choice) => { if (going.current) return; going.current = true; setHidden(Infinity); try { await onAnswer(pick); } catch (error) { setHidden(Date.now()); throw error; } finally { going.current = false; } };
  return <DocSheet {...rest} doc={doc.answer && Date.parse(doc.answer.at) <= hidden ? { ...doc, answer: undefined } : doc} onAnswer={answer} />;
}

export function HubScreen({ theme, host, layout, navigation, params: routeParams, openScreen, client }: PluginScreenProps & { client: PluginClientContext }) {
  const { world, failed } = useWorld(), paseo = usePaseo(), home = useRpc(secretaryHomeRpc), { compact } = layout, tick = useNow(), now = Math.max(tick, world?.t ?? 0), status = useHosts().find(one => one.serverId === host.id)?.status;
  // 휴대폰에서 쌓은 겹이면 depth가 있다. 맨 밑의 허브는 늘 비서 대화다.
  const hostId = host.id, params = hostPlace(hostId, routeParams), saved = place(hostId);
  const depth = Number(params.depth ?? 0), pushed = compact && depth > 0;
  const resume = compact && routeParams.hubResume ? compactPlaces.get(hostId) : undefined;
  const from = depth ? { talk: params.talk ?? null, panel: (params.panel ?? null) as Panel | null } : compact ? resume ?? { talk: null, panel: null } : saved;
  const [talk, setTalk] = useState(from.talk), [doc, setDoc] = useState<{ agentId: string; id: string } | null>(null), [panel, setPanel] = useState(from.panel), [menu, setMenu] = useState(false), [top, setTop] = useState(true);
  useEffect(() => { if (!compact) Object.assign(saved, { talk, panel }); }, [compact, saved, talk, panel]);
  const waiting = useMemo(() => world ? waitingOf(world) : [], [world]), running = useMemo(() => world ? runningOf(world, waiting, now) : [], [world, waiting, now]), projects = useMemo(() => world ? projectsOf(world, waiting) : [], [world, waiting]);
  const front = !!useActionScope("front"), rows = useHubRows(hostId, waiting.length, front);
  const moves = useHubNavigation(front, hostId, routeParams.hubStep, routeParams.hubEntry === "1", pushed);
  const onward = (at: Omit<At, "hostId" | "hubStep">) => moves.push(hostId, hubStep => push(openScreen, { ...at, hostId, hubStep }, depth + 1));
  const previous = (count: number) => { if (!moves.pop(count)) pop(openScreen, count); };
  const tileTalk = params.of ?? (!pushed ? resume?.of : undefined);
  const pickHost = (id: string, open: OpenHub) => {
    if (compact) compactPlaces.set(hostId, { talk, panel, of: tileTalk });
    moves.push(id, hubStep => open({ hubStep, hubResume: "1" }));
  };

  // 비서 대화. 없으면 하나를 연다. 새로 연 것은 목록에 오기 전에도 바로 보인다.
  const [made, setMade] = useState<string | null>(null), [trouble, setTrouble] = useState<string | null>(null), found = world && secretaryOf(world), secretary = (made && !world?.by[made] ? made : found?.id) ?? null;
  const openOne = useCallback(async (fresh = false) => { setTrouble(null); try { const { cwd } = await home({}); setMade(await openSecretary(paseo as any, cwd, fresh)); } catch (error) { setTrouble(String((error as Error)?.message ?? error)); } }, [home, paseo]);
  useEffect(() => { if (made && world?.by[made]) setMade(null); }, [made, world]);
  const opening = useRef(false); useEffect(() => { if (!world || secretary || trouble || depth || opening.current) return; opening.current = true; void openOne().finally(() => { opening.current = false; }); }, [world, secretary, trouble, depth, openOne]);

  const peer = talk && talk !== secretary ? world?.by[talk] : undefined, sheet: Doc | undefined = doc && world ? world.docs.find(one => one.id === doc.id && one.agentId === doc.agentId) : undefined, graph = useSideTile("graph", hostId);
  const toSecretary = () => { setDoc(null); setMenu(false); if (pushed) previous(depth); else { setTalk(null); setPanel(null); } };
  const open = (id: string | null) => { const other = id === secretary ? null : id; if (!other && compact) return toSecretary(); setMenu(false); setDoc(null); if (compact) onward({ talk: other! }); else setTalk(other); };
  // 휴대폰의 타일은 보던 대화 위에 한 겹, 결재함과 프로젝트는 그 타일 위에 또 한 겹이다. 닫으면 보던 대화로 온다.
  const openPanel = (to: Panel | null) => { setDoc(null); if (!compact || !pushed && panel) setPanel(to); else if (!to) previous(Math.min(panel === "tiles" ? 1 : 2, depth)); else if (panel && to === "tiles") previous(1); else onward({ panel: to, ...(to === "tiles" && talk ? { of: talk } : {}) }); };
  const openDoc = (agentId: string, id?: string) => { if (!id) return open(agentId); if (!compact) setTalk(agentId === secretary ? null : agentId); setDoc({ agentId, id }); };
  const answer = async (one: Doc, pick: Choice) => { await answerDoc(paseo.agents.ref(one.agentId) as any, one, pick); setDoc(now => now?.id === one.id && now.agentId === one.agentId ? null : now); };
  // 탭은 보던 대화의 것이다. 휴대폰에서는 타일이 그 대화 위의 겹이라 params로 받는다.
  const mine = peer ?? (panel === "tiles" && tileTalk ? world?.by[tileTalk] : undefined), leave = (id: string, workspaceId: string | null | undefined) => navigation ? () => { navigation.openAgent({ agentId: id }); leaveTo(client, workspaceId, compact ? { talk: id, hostId } : undefined); } : undefined;
  const talkProps = mine?.workspaceId ? { client, theme, hostId, agentId: mine.id, workspaceId: mine.workspaceId, navigation, compact, onWorkspace: leave(mine.id, mine.workspaceId) } : null;
  const toGraph = (id: string) => { try { openGraph(client, navigation, world!.by[id]!, compact, hostId); } catch (error) { console.warn("그래프 열기", error); } };
  const fresh = () => { if (!found || found.lastUserAt) void openOne(true); open(null); }; // 아직 아무 말도 하지 않은 대화가 있으면 그것이 새 대화다

  useEffect(() => { if (depth) return; stay(); return forget; }, [depth]);
  // 겹 위에서 앱 메뉴의 "허브"를 누르면 새로 연다. 겹을 걷으면 열려 있던 메뉴가 한 번을 먹는다.
  const fromMenu = () => pushed ? openScreen({ screenId: "main" }) : toSecretary();
  const latest = useRef(fromMenu); latest.current = fromMenu;
  useEffect(() => front ? hubInFront(hostId, () => latest.current()) : undefined, [front, hostId]);
  useBack(() => {
    const move = moves.hardwareBack(menu || pushed || !!panel || !!peer);
    if (move !== undefined) return move;
    if (menu) setMenu(false);
    else if (pushed) return false;
    else if (panel) setPanel(null);
    else if (peer) setTalk(null);
    else return passOver();
    return true;
  });

  // 칸이 휴대폰 화면을 덮었거나 답할 대화를 이미 보고 있으면, 링은 비서 대화로 돌아가는 단추다.
  const next = compact && panel || peer?.id === waiting[0]?.agentId ? null : waiting[0]?.agentId ?? null;
  const kind = ringOf({ host: status, world, failed: !!failed, noSecretary: !!trouble && !secretary, waiting: waiting.length }), onRing = () => { if (!secretary && trouble) void openOne(); open(next); };
  const ringLabel = `비서 상태 ${ringWord[kind]}. ${waiting.length ? `답할 것 ${waiting.length}건. ` : ""}누르면 ${next ? "답할 대화를 엽니다" : "비서 대화로 갑니다"}`;
  const Voice = useVoiceSeat(hostId);
  const chat = (id: string, shown: boolean) => <View key={"chat:" + id} style={{ flex: 1, minHeight: 0, display: shown ? "flex" : "none" }}><Detail.Provider value={openDoc}><AgentChat agentId={id} /></Detail.Provider>{Voice && <Voice agentId={id} theme={theme} compact={compact} active={front && shown} />}</View>;
  return <View style={{ flex: 1 }}>
    <HostTabs theme={theme} rows={rows} onPick={pickHost} />
    <Shell theme={theme} compact={compact} panel={panel} onPanel={openPanel} onMenu={() => setMenu(true)}
      title={peer ? [peer.role && roleName[peer.role], peer.role === "secretary" ? stamp(spoke(peer), now) : peer.parent || !peer.role ? peer.title : peer.project].filter(Boolean).join(" · ") : null}
      tools={peer ? <>{talkProps && <EarlyGraph hostId={hostId} workspaceId={talkProps.workspaceId} agentId={peer.id} />}<ToSecretary theme={theme} onPress={() => open(null)} /></> : null}
      ring={!top || compact && panel ? <Ring small theme={theme} kind={kind} waiting={waiting.length} size={48} accessibilityLabel={ringLabel} onPress={onRing} /> : null}
      page={!world ? null : panel === "tiles" ? <ScrollView>{talkProps && <View style={{ borderBottomWidth: 1, borderColor: theme.colors.border }}><EmbeddedTiles {...talkProps} /></View>}<Tiles hostId={hostId} theme={theme} waiting={waiting.length} onOpen={openPanel} /></ScrollView> : panel === "inbox" ? <Inbox theme={theme} compact={compact} world={world} waiting={waiting} now={now} onOpen={openDoc} />
        : panel === "projects" ? <Projects theme={theme} rows={projects} now={now} onDoc={openDoc} onChat={open} onGraph={graph ? toGraph : undefined} /> : panel ? <OwnPage key={panel} hostId={hostId} theme={theme} compact={compact} name={panel} /> : null}
      sheet={sheet && world ? <AnswerSheet key={sheet.agentId + sheet.id} theme={theme} compact={compact} doc={sheet} from={roleName[world.by[sheet.agentId]!.role ?? "lead"]} onClose={() => setDoc(null)} onAnswer={pick => answer(sheet, pick)} /> : null}>
      <Home theme={theme} compact={compact} ring={kind} ringLabel={ringLabel} onRing={onRing} waiting={waiting} folded={!compact && panel === "inbox"} onInbox={() => openPanel("inbox")} running={running} selectedId={peer?.id ?? null} peer={!!peer} onOpen={open} onTop={setTop}>
        {failed || trouble ? <View style={{ padding: space[12] }}><FailureLine theme={theme} compact={compact} text={trouble ?? "대화 목록을 읽지 못했습니다."} action={trouble ? { label: "다시 시도", onPress: () => void openOne() } : undefined} /></View> : null}
        {/* 비서 대화는 숨기기만 한다. 쓰던 글과 읽던 자리가 남는다. 휴대폰에서 쌓은 겹이면 밑에 깔린 허브에 이미 있다. */}
        {secretary && !pushed && chat(secretary, !peer)}{peer && chat(peer.id, true)}
      </Home>
    </Shell>
    {menu && world && <History theme={theme} compact={compact} onNew={fresh} rows={secretariesOf(world)} current={secretary} selected={peer?.id ?? null} now={now} onOpen={open} onClose={() => setMenu(false)} />}
  </View>;
}

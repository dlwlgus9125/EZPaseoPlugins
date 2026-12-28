// 그래프 탭. 대화 하나를 받아 그 업무 전체를 그린다. 그 대화가 맡은 일이 있으면 그 노드를 고른 채 연다.
import { useAgents, useTabState, type PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { Loading } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { graphOf, nodeFor } from "../shared/derive";
import { crowded, flowOf } from "../shared/flow";
import { foldDone } from "../shared/fold";
import { arrange } from "../shared/layout";
import { rootOf, team } from "../shared/record";
import { defaultView, viewSchema, type Graph, type Plot, type Size } from "../shared/shape";
import { GraphContext, type DetailTab } from "./graph-context";
import { goBack, useBack } from "./kit/back";
import { FailureLine } from "./kit/failure-line";
import { createMotionScope, MotionContext, useForeground, useReduceMotion } from "./kit/motion";
import { space, type } from "./kit/style";
import { useWorld } from "./kit/use-world";
import { useProfiles } from "./look";
import { usePast } from "./use-past";
import { useSilent } from "./use-silent";
import { Viewer, type Seen } from "./viewer";
import { hasSideMap, mapDockPadding, mapFrame } from "./viewport";

/** 멈춘 일은 때가 지나야 드러나므로 갱신이 없어도 가끔 다시 본다. */
function useNow() { const [now, setNow] = useState(Date.now); useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []); return now; }
/** 그림에 나오는 것이 그대로면 앞의 것을 준다. 도는 대화가 갱신을 자주 보내도 그때마다 다시 그리지 않는다. */
function useSame<T extends Graph>(graph: T | undefined) { const last = useRef<{ text: string; graph?: T }>({ text: "" }), text = graph ? JSON.stringify(graph) : ""; if (text !== last.current.text) last.current = { text, graph }; return last.current.graph; }
/** 안 바뀐 카드와 선은 앞의 객체를 그대로 쓴다. 카드 하나의 글이 바뀌면 그 카드만 다시 그린다. */
function useKept(plot: Plot | undefined) {
  const last = useRef<Plot>(undefined);
  return useMemo(() => {
    if (!plot || !last.current) return last.current = plot; const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b), { nodes, lines, labels } = last.current, old = new Map(nodes.map(node => [node.id, node]));
    return last.current = { ...plot, nodes: plot.nodes.map(node => { const was = old.get(node.id); return was && same(was, node) ? was : node; }), lines: same(plot.lines, lines) ? lines : plot.lines, labels: same(plot.labels, labels) ? labels : plot.labels };
  }, [plot]);
}

/** 그래프가 아직 없을 때의 자리. */
function Blank({ onBack, children }: { onBack(): boolean; children: ReactNode }) { useBack(onBack); return <View style={{ flex: 1, padding: space[24], justifyContent: "center", alignItems: "center" }}>{children}</View>; }

export function GraphPanel({ theme, workspaceId, params: { agentId }, revision, tab: own, navigation }: PluginWorkspacePanelProps<{ agentId: string }>) {
  const c = theme.colors, { world: live, failed } = useWorld(), { world: whole, done } = usePast(live, agentId), now = useNow(), errors = useAgents({ where: agent => agent.status === "error" });
  const root = whole?.by[agentId] ? rootOf(whole, agentId) : undefined, profiles = useProfiles();
  const world = useMemo(() => whole && root ? team(whole, root) : undefined, [whole, root]), broken = errors.map(agent => agent.id).join(), silent = useSilent(world, now);
  const graph = useSame(useMemo(() => { if (!world || !root) return; const at = Math.max(now, world.t); return flowOf(graphOf({ world, now: at, broken: new Set(broken.split(",")), silent }, root), world, root, profiles, at); }, [world, root, now, broken, silent, profiles]));

  const [size, setSize] = useState<Size>(), [view, setView] = useTabState(own, viewSchema, defaultView), [tab, setTab] = useState<DetailTab>("given"), all = useMemo(() => graph && [graph.lead, ...graph.nodes], [graph]);
  const plot = useKept(useMemo(() => {
    if (!graph || !size) return; const shown = crowded(view.folded ? foldDone(graph) : graph), at = (width: number) => arrange(shown, view.horizontal, { ...size, width }), wide = at(size.width);
    // 세로로 넘치면 옆에 작은 지도가 붙는다. 그만큼 뺀 폭으로 다시 놓는다. 상세가 열려도 이 폭은 그대로라 카드의 자리가 바뀌지 않는다.
    return hasSideMap(size) && wide.height > size.height - 90 ? at(size.width - mapFrame(size, wide, true).width - mapDockPadding) : wide;
  }, [graph, view, size]));
  const ready = !!graph, seen = useMemo((): Seen => ({ position: { x: 0, y: 0 }, selectedId: graph ? nodeFor(graph, agentId) : null }), [agentId, revision, ready]);
  const [motion] = useState(createMotionScope), still = useReduceMotion(), foreground = useForeground(); useEffect(() => motion.update({ reduceMotion: still, foreground, workspaceOpen: false, sheetOpen: false, activeTab: null }), [motion, still, foreground]);

  const onBack = () => goBack(workspaceId);
  return <MotionContext.Provider value={motion}><View testID="graph-page" style={{ flex: 1, minHeight: 0, backgroundColor: c.surface0 }} onLayout={({ nativeEvent: { layout } }) => { if (layout.width && layout.height) setSize(before => before?.width === layout.width && before.height === layout.height ? before : { width: layout.width, height: layout.height }); }}>
    {plot && world && all ? <GraphContext.Provider value={{ world, tab, setTab }}><Viewer key={`${agentId} ${revision} ${view.horizontal}`} plot={plot} all={all} theme={theme} seen={seen} view={view} onView={setView} onBack={onBack} onOpenAgent={navigation ? id => navigation.openAgent({ agentId: id }) : undefined} /></GraphContext.Provider>
      : <Blank onBack={onBack}>{failed ? <FailureLine theme={theme} compact text={`대화 목록을 읽지 못했습니다. ${failed}`} /> : done && !root ? <Text style={{ ...type.body, color: c.foregroundMuted }}>대화를 찾을 수 없습니다.</Text> : <Loading />}</Blank>}
  </View></MotionContext.Provider>;
}

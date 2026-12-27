// 그림판. 끌어 옮기고, 키우고, 노드를 고르고, 작은 지도와 상세를 붙인다.
import { useActionHandler, useActionScope } from "@getpaseo/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, PanResponder, Platform, Pressable, ScrollView, Text, View, type GestureResponderEvent } from "react-native";
import { awaiting, flowing } from "../shared/derive";
import type { GraphView, Node, PlacedNode, Plot, Point, Size } from "../shared/shape";
import { Detail } from "./detail";
import { Edges, Legend } from "./edges";
import { Button } from "./kit/button";
import { useBack } from "./kit/back";
import { hasPaseoExport } from "./kit/host-exports";
import { useForeground, useReduceMotion } from "./kit/motion";
import type { Theme } from "./kit/parts";
import { pressTarget, radius, space, type } from "./kit/style";
import { Minimap } from "./minimap";
import { NodeCard, nodeLabel } from "./node";
import { StageBand } from "./stage";
import { ViewToggles, ZoomTools } from "./tools";
import { anchorCamera, boundCamera, fitScale, mapFrame, maxScale, midpoint, minScale, nodeTarget, revealBox, targetsOverlap, worldPoint, type Camera } from "./viewport";
import { byPointer } from "./web";

/** 배치를 바꿔 다시 그려도 남는 것: 보던 자리와 고른 노드 */
export interface Seen { position: Point; scale?: number; fitted?: boolean; selectedId: string | null }
const scopeName = "graph", epsilon = 0.0001, directions = [["graph.left", "그래프에서 왼쪽으로 이동", -1, 0, "←"], ["graph.right", "그래프에서 오른쪽으로 이동", 1, 0, "→"], ["graph.up", "그래프에서 위로 이동", 0, -1, "↑"], ["graph.down", "그래프에서 아래로 이동", 0, 1, "↓"]] as const;
export const directionKeys = [["graph.left", "ArrowLeft"], ["graph.right", "ArrowRight"], ["graph.up", "ArrowUp"], ["graph.down", "ArrowDown"]].map(([id, key]) => ({ id: id!, key: key!, title: directions.find(one => one[0] === id)![1], scope: scopeName }));

function DirectionKeys({ move }: { move(direction: Point): boolean }) {
  const scope = useActionScope(scopeName);
  const step = (x: number, y: number) => () => move({ x, y }) ? undefined : { handled: false as const };
  useActionHandler("graph.left", step(-1, 0), { scope });
  useActionHandler("graph.right", step(1, 0), { scope });
  useActionHandler("graph.up", step(0, -1), { scope });
  useActionHandler("graph.down", step(0, 1), { scope });
  return null;
}
function focusOn(control?: View | null) { control?.focus(); if (control && Platform.OS !== "web") AccessibilityInfo.sendAccessibilityEvent(control, "focus"); }
function nextNode(nodes: readonly PlacedNode[], from: PlacedNode, direction: Point) {
  const origin = midpoint(from); let best: PlacedNode | undefined, least = Infinity;
  for (const node of nodes) { const x = node.x + node.width / 2 - from.x - origin.x, y = node.y + node.height / 2 - from.y - origin.y, along = x * direction.x + y * direction.y, score = along + 2 * Math.abs(x * direction.y - y * direction.x); if (along > 0 && score < least) { best = node; least = score; } }
  return best;
}
function pinchOf(event: GestureResponderEvent | null, origin: Point) { const [a, b] = event?.nativeEvent.touches ?? []; return a && b ? { point: { x: (a.pageX + b.pageX) / 2 - origin.x, y: (a.pageY + b.pageY) / 2 - origin.y }, distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1 } : undefined; }
/** 지금 하는 노드의 표시가 천천히 깜빡인다. */
function usePulse(active: boolean) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => { if (!active) { opacity.setValue(1); return; } const run = Animated.loop(Animated.sequence([0.35, 1].map(toValue => Animated.timing(opacity, { toValue, duration: 700, useNativeDriver: false })))); run.start(); return () => run.stop(); }, [active, opacity]);
  return opacity;
}

/** all: 접기 전의 노드. 완료 줄을 눌렀을 때와 "완료 n/m"에 쓴다. */
export function Viewer({ plot: graph, all, theme, seen, view, onView, onBack, onOpenAgent }: { plot: Plot; all: readonly Node[]; theme: Theme; seen: Seen; view: GraphView; onView(view: GraphView): void; onBack(): boolean; onOpenAgent?(agentId: string): void }) {
  const c = theme.colors, button = { theme, compact: true } as const;
  const camera = useRef<Camera>({ ...seen.position, scale: seen.scale ?? 1 }), fitted = useRef(seen.fitted ?? false), touched = useRef(seen.scale !== undefined);
  const animated = useRef({ x: new Animated.Value(camera.current.x), y: new Animated.Value(camera.current.y), scale: new Animated.Value(camera.current.scale) }).current;
  const field = useRef<View>(null), origin = useRef<Point>({ x: 0, y: 0 }), viewport = useRef<Size>({ width: 0, height: 0 }), paintMap = useRef<((camera: Camera) => void) | null>(null);
  const [body, setBody] = useState<Size>({ width: 0, height: 0 }), [size, setSize] = useState<Size>({ width: 0, height: 0 }), [scale, setScale] = useState(camera.current.scale), [, refresh] = useState(0), [outer, setOuter] = useState(0);
  const [mapWanted, setMapWanted] = useState<boolean>(), [mapFocused, setMapFocused] = useState(false), [toolsOpen, setToolsOpen] = useState(false), [listOpen, setListOpen] = useState(false), [focusedId, setFocusedId] = useState<string | null>(null), [selectedId, setSelectedId] = useState(seen.selectedId);
  const controls = useRef(new Map<string, View>()), pendingFocus = useRef<string | null>(null), listTitle = useRef<View>(null), listControl = useRef<View>(null), lastListed = useRef<string | null>(null), leavingList = useRef(false);
  // 고른 노드가 접혀 있으면 그것을 접고 있는 완료 줄이 대신 켜진다.
  const holder = graph.nodes.find(node => node.id === selectedId || node.members?.includes(selectedId ?? "")), selected = holder && (all.find(node => node.id === selectedId) ?? holder);
  const targets = useMemo(() => graph.nodes.map(node => nodeTarget(node, scale, graph)), [graph, scale]), overlap = useMemo(() => targetsOverlap(targets), [targets]);
  const beside = outer >= 900, detailWidth = Math.min(560, Math.round(outer * 0.46)), hidden = (!!selected && !beside) || listOpen, foreground = useForeground(), still = useReduceMotion(), moving = foreground && !hidden && !still;
  const active = useMemo(() => graph.flowing ? new Set(graph.flowing) : flowing(graph), [graph]), asked = useMemo(() => graph.awaiting ? new Set(graph.awaiting) : awaiting(graph), [graph]);
  const live = (node: Node) => node.status === "running" && (!graph.stages || !node.still);
  const current = graph.nodes.find(node => node.kind === "work" && live(node)) ?? graph.nodes.find(live), pulse = usePulse(!!current && moving);
  const roomy = body.width >= 440 && body.height >= 360, extent = graph.stages ? scale : 1;
  const dock = !(selected && beside) && !!body.width && !!body.height && (body.width + 1 < graph.width * extent || body.height + 1 < graph.height * extent);
  const mapOpen = dock && (mapWanted ?? roomy), frame = useMemo(() => mapFrame(body, graph, roomy), [body, graph.width, graph.height, roomy]);

  const move = useMemo(() => (next: Camera) => {
    camera.current = boundCamera(next, viewport.current, graph); animated.x.setValue(camera.current.x); animated.y.setValue(camera.current.y); animated.scale.setValue(camera.current.scale); paintMap.current?.(camera.current);
    if (touched.current) Object.assign(seen, { position: { x: camera.current.x, y: camera.current.y }, scale: camera.current.scale, fitted: fitted.current });
  }, [animated, graph.width, graph.height, seen]);
  const commit = useMemo(() => () => { setScale(camera.current.scale); refresh(value => value + 1); }, []), took = (fit = false) => { touched.current = true; fitted.current = fit; };
  function select(id: string | null) { seen.selectedId = id; setSelectedId(id); }
  useEffect(() => { if (selected || !pendingFocus.current) return; focusOn(controls.current.get(pendingFocus.current) ?? listControl.current); pendingFocus.current = null; }, [selected]);
  useEffect(() => { if (listOpen) focusOn(listTitle.current); else if (leavingList.current) { leavingList.current = false; focusOn(overlap ? listControl.current : controls.current.get(lastListed.current ?? "") ?? controls.current.values().next().value); } }, [listOpen, overlap]);
  useEffect(() => { if (!mapOpen) setMapFocused(false); }, [mapOpen]);

  const measure = () => field.current?.measure?.((_x, _y, _width, _height, x, y) => { origin.current = { x, y }; });
  // 웹에서는 카드 위에서 끌어도 놓을 때 누름이 따라온다. 끌고 난 바로 뒤의 누름은 노드를 열지 않는다.
  const draggedAt = useRef(0), start = useRef({ camera: camera.current, dx: 0, dy: 0, pinch: pinchOf(null, origin.current) });
  // 휴대폰 앱은 화면을 옆으로 밀면 메뉴나 사이드 패널을 연다. 움직인 뒤에 잡으면 앱이 먼저 가져가므로, 그림이 옆으로 넘칠 때는 닿는 순간 잡는다. 그때는 노드가 누름을 받지 못하니 뗀 자리로 연다.
  const caught = useRef(false);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onStartShouldSetPanResponderCapture: event => { caught.current = event.nativeEvent.touches.length === 1 && latest.current.wide(); return caught.current || event.nativeEvent.touches.length > 1; },
    onMoveShouldSetPanResponderCapture: (event, { dx, dy }) => event.nativeEvent.touches.length > 1 || Math.hypot(dx, dy) > 4,
    onPanResponderGrant: event => { measure(); start.current = { camera: camera.current, dx: 0, dy: 0, pinch: pinchOf(event, origin.current) }; },
    onPanResponderMove: (event, { dx, dy }) => {
      const pinch = pinchOf(event, origin.current); if (!!pinch !== !!start.current.pinch) start.current = { camera: camera.current, dx, dy, pinch };
      const from = start.current; if (!pinch && Math.hypot(dx - from.dx, dy - from.dy) <= 4) return; took(); draggedAt.current = Date.now(); caught.current = false;
      move(pinch && from.pinch ? anchorCamera(worldPoint(from.camera, from.pinch.point), pinch.point, from.camera.scale * pinch.distance / from.pinch.distance, viewport.current, graph) : { ...from.camera, x: from.camera.x + dx - from.dx, y: from.camera.y + dy - from.dy });
    },
    onPanResponderRelease: ({ nativeEvent: { pageX, pageY } }) => { if (caught.current) { latest.current.tap(worldPoint(camera.current, { x: pageX - origin.current.x, y: pageY - origin.current.y })); return; } if (draggedAt.current) draggedAt.current = Date.now(); commit(); }, onPanResponderTerminate: commit, onPanResponderTerminationRequest: () => false, onShouldBlockNativeResponder: () => true,
  }), [commit, move]);
  function zoomTo(next: number, fit = false) { const now = viewport.current; if (!now.width || !now.height) return; took(fit); move(anchorCamera(fit ? midpoint(graph) : worldPoint(camera.current, midpoint(now)), midpoint(now), next, now, graph)); commit(); }
  function resize(next: Size) {
    const old = viewport.current; if (!next.width || !next.height || old.width === next.width && old.height === next.height) return; viewport.current = next; measure();
    if (fitted.current) zoomTo(fitScale(next, graph), true);
    else if (touched.current && old.width) move(anchorCamera(worldPoint(camera.current, midpoint(old)), midpoint(next), camera.current.scale, next, graph));
    else { const first = graph.nodes[0]; move(!touched.current && first ? { ...camera.current, x: Math.min(0, (next.width - first.width) / 2 - first.x), y: Math.min(0, next.height - first.height - first.y) } : camera.current); }
    setSize(next); commit();
  }
  useEffect(() => { const now = viewport.current; if (!now.width || !now.height) return; if (fitted.current) zoomTo(fitScale(now, graph), true); else { move(camera.current); commit(); } }, [graph.width, graph.height, move]);
  function reveal(node: PlacedNode) { if (!viewport.current.width) return; const next = revealBox(camera.current, nodeTarget(node, camera.current.scale, graph), viewport.current, graph); if (next.x === camera.current.x && next.y === camera.current.y) return; took(); move(next); commit(); }
  useEffect(() => { if (holder && beside) reveal(holder); }, [selected?.id, size.width, beside]);
  function moveMap(direction: Point) { took(); move({ ...camera.current, x: camera.current.x - 44 * direction.x, y: camera.current.y - 44 * direction.y }); commit(); }
  function onKey(direction: Point) { if (mapFocused && mapOpen) { moveMap(direction); return true; } const node = graph.nodes.find(one => one.id === focusedId), next = node && nextNode(graph.nodes, node, direction); if (!next) return false; reveal(next); focusOn(controls.current.get(next.id)); return true; }
  const closeDetail = () => { pendingFocus.current = holder?.id ?? selected?.id ?? null; select(null); }, closeList = () => { leavingList.current = true; setListOpen(false); };
  useBack(() => { if (selected) closeDetail(); else if (listOpen) closeList(); else return onBack(); return true; });

  const smallest = !size.width || scale <= minScale(size, graph) + epsilon, biggest = !size.width || scale >= maxScale - epsilon, ratio = `${Math.round(scale * 100)}%`, narrow = body.width > 0 && body.width < 440, covered = { accessibilityElementsHidden: hidden, importantForAccessibility: hidden ? "no-hide-descendants" : "auto" } as const;
  const openable = !overlap && !listOpen, wide = () => Platform.OS !== "web" && !toolsOpen && graph.width * camera.current.scale > viewport.current.width + 1;
  const tap = ({ x, y }: Point) => { const hit = openable ? graph.nodes.findLast((_, index) => { const box = targets[index]!; return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height; }) : undefined; if (hit) select(hit.id); };
  const latest = useRef({ reveal, select, wide, tap }); latest.current = { reveal, select, wide, tap };
  const controlOf = (id: string) => (control: View | null) => { if (control) controls.current.set(id, control); else controls.current.delete(id); };
  return <View onLayout={({ nativeEvent: { layout } }) => setOuter(layout.width)} style={{ flex: 1, paddingRight: selected && beside ? detailWidth : 0 }}>
    {!hidden && foreground && (focusedId || mapFocused && mapOpen) && hasPaseoExport("useActionScope") && hasPaseoExport("useActionHandler") && <DirectionKeys move={onKey} />}
    <View {...covered} style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: c.surface1 }}>
      <ViewToggles theme={theme} view={view} onChange={onView} nodes={all} />
      <ZoomTools theme={theme} items={[...(narrow ? [] : [{ label: "−", name: "축소", disabled: smallest, onPress: () => zoomTo(scale / 1.25) }, { label: ratio, name: `배율 ${ratio} · 100%로 돌아가기`, onPress: () => zoomTo(1) }, { label: "+", name: "확대", disabled: biggest, onPress: () => zoomTo(scale * 1.25) }]),
        { label: "맞춤", name: "전체 맞춤", onPress: () => zoomTo(fitScale(viewport.current, graph), true) }, ...(narrow ? [{ label: "⋯", name: "그래프 확대 및 이동", expanded: toolsOpen, onPress: () => setToolsOpen(!toolsOpen) }] : [])]} />
      {(overlap || listOpen) && <Pressable ref={listControl} accessibilityRole="button" accessibilityLabel="노드 목록" accessibilityState={{ expanded: listOpen }} onPress={() => { lastListed.current = null; setListOpen(true); setToolsOpen(false); }} style={{ ...pressTarget, justifyContent: "center", paddingHorizontal: space[8] }}><Text style={{ ...type.label, color: c.foreground }}>노드 목록</Text></Pressable>}
    </View>
    <View testID="orchestration-body" onLayout={({ nativeEvent: { layout } }) => setBody(before => before.width === layout.width && before.height === layout.height ? before : { width: layout.width, height: layout.height })} style={{ flex: 1, flexDirection: roomy ? "row" : "column" }}>
      <View ref={field} collapsable={false} testID="hub-orchestration-viewer" {...(hidden ? {} : pan.panHandlers)} onLayout={({ nativeEvent: { layout } }) => resize({ width: layout.width, height: layout.height })} style={{ flex: 1, overflow: "hidden", backgroundColor: c.surface0 }}>
        <Animated.View testID="orchestration-world" pointerEvents={hidden ? "none" : "box-none"} {...covered} style={{ position: "absolute", width: graph.width, height: graph.height, transformOrigin: "top left", transform: [{ translateX: animated.x }, { translateY: animated.y }, { scale: animated.scale }] }}>
          {graph.stages?.map(band => <StageBand key={band.id} band={band} theme={theme} dim={view.dim} />)}
          <Edges theme={theme} edges={graph.edges} active={active} moving={moving} />
          {graph.nodes.map((node, index) => <NodeCard key={node.id} node={node} theme={theme} staged={!!graph.stages} target={overlap ? node : targets[index]!} control={controlOf(node.id)} focused={!selected && node.id === focusedId} selected={node.id === holder?.id} pulse={moving && node.id === current?.id ? pulse : undefined} dimmed={view.dim} asked={asked.has(node.id)}
            onFocus={event => { setFocusedId(node.id); if (!byPointer(event)) latest.current.reveal(node); }} onBlur={() => setFocusedId(before => before === node.id ? null : before)} onOpen={openable ? () => { if (Date.now() - draggedAt.current > 100) latest.current.select(node.id); } : undefined} />)}
        </Animated.View>
        {narrow && toolsOpen && !selected && <View style={{ position: "absolute", top: space[8], right: space[8], left: space[8], gap: space[4], padding: space[8], borderRadius: radius.control, backgroundColor: c.surface1 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[4] }}>
            <Button {...button} label="−" accessibilityLabel="축소" disabled={smallest} onPress={() => zoomTo(scale / 1.25)} /><Button {...button} label="+" accessibilityLabel="확대" disabled={biggest} onPress={() => zoomTo(scale * 1.25)} /><Button {...button} label="100%" accessibilityLabel="배율 100%로 복원" onPress={() => zoomTo(1)} /></View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[4] }}>{directions.map(([id, name, x, y, arrow]) => <Button key={id} {...button} label={arrow} accessibilityLabel={name} onPress={() => moveMap({ x, y })} />)}</View>
        </View>}
      </View>
      {dock && <View testID="orchestration-map-dock" {...covered} pointerEvents={hidden ? "none" : "auto"} style={{ flexShrink: 0, flexDirection: roomy ? "column" : "row", justifyContent: "flex-end", alignItems: "flex-end", gap: 4, paddingHorizontal: space[8], paddingVertical: 4, backgroundColor: c.surface1, borderColor: c.border, borderLeftWidth: roomy ? 1 : 0, borderTopWidth: roomy ? 0 : 1 }}>
        <Button {...button} label={mapOpen ? "×" : "미니맵"} accessibilityLabel={mapOpen ? "미니맵 닫기" : "미니맵 열기"} expanded={mapOpen} onPress={() => setMapWanted(!mapOpen)} />
        {mapOpen && <Minimap graph={graph} plot={size} frame={frame} theme={theme} camera={camera} paintMap={paintMap} move={next => { took(); move(next); }} commit={commit} onDirection={moveMap} onFocus={setMapFocused} active={foreground} />}
      </View>}
    </View>
    {!graph.stages && !!graph.edges.length && <Legend theme={theme} hidden={hidden} />}
    {(overlap || listOpen) && <Text {...covered} style={{ ...type.caption, color: c.foregroundMuted, padding: space[8], opacity: hidden ? 0 : 1 }}>노드를 선택하려면 목록을 열거나 그래프를 확대하십시오.</Text>}
    {listOpen && <View accessibilityElementsHidden={!!selected} importantForAccessibility={selected ? "no-hide-descendants" : "auto"} pointerEvents={selected ? "none" : "auto"} style={{ position: "absolute", inset: 0, padding: space[16], backgroundColor: c.surface0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><View ref={listTitle} focusable accessibilityRole="header" accessibilityLabel="노드 목록 제목"><Text style={{ ...type.heading, color: c.foreground }}>노드 목록</Text></View><Button {...button} label="그래프 보기" onPress={closeList} /></View>
      <ScrollView>{graph.nodes.map(node => { const label = nodeLabel(node, asked.has(node.id)); return <Pressable key={node.id} accessibilityRole="button" accessibilityLabel={label} ref={controlOf(node.id)} onFocus={() => { lastListed.current = node.id; }} onPress={() => { lastListed.current = node.id; select(node.id); }}
        style={({ pressed }) => ({ ...pressTarget, justifyContent: "center", padding: space[8], borderBottomWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surface2 : c.surface0 })}><Text style={{ ...type.label, color: c.foreground }}>{label}</Text></Pressable>; })}</ScrollView>
    </View>}
    {selected && <Detail key={selected.id} beside={beside ? detailWidth : 0} full={outer} theme={theme} all={all} node={selected} holder={holder} onSelect={select} onClose={closeDetail} onOpenAgent={onOpenAgent} />}
  </View>;
}

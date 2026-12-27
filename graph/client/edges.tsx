// 선, 화살표, 선을 따라가는 원, 아래의 선 이름.
import { memo, useEffect, useMemo, useRef } from "react";
import { Animated, Text, View } from "react-native";
import { edgeText, type EdgeKind, type PlacedEdge, type Point } from "../shared/shape";
import type { Theme } from "./kit/parts";
import { type } from "./kit/style";

/** x, y는 막대의 가운데다. 그 점을 두고 angle만큼 돌린다. */
export interface Segment { x: number; y: number; length: number; angle: number }
export function segmentsOf(points: readonly Point[], dash?: [number, number]): Segment[] {
  const all: Segment[] = []; let distance = 0;
  points.slice(1).forEach((b, index) => {
    const a = points[index]!, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy); if (!length) return;
    const add = (from: number, to: number) => all.push({ x: a.x + dx * ((from + to) / 2 / length), y: a.y + dy * ((from + to) / 2 / length), length: to - from, angle: Math.atan2(dy, dx) * 180 / Math.PI });
    if (!dash) add(0, length);
    else for (let at = Math.floor(distance / (dash[0] + dash[1])) * (dash[0] + dash[1]); at < distance + length; at += dash[0] + dash[1]) { const from = Math.max(distance, at), to = Math.min(distance + length, at + dash[0]); if (to > from) add(from - distance, to - distance); }
    distance += length;
  });
  return all;
}
export const Bar = ({ segment, color, opacity, width = 2 }: { segment: Segment; color: string; opacity: number; width?: number }) => <View pointerEvents="none" style={{ position: "absolute", left: segment.x - segment.length / 2, top: segment.y - width / 2, width: segment.length, height: width, backgroundColor: color, opacity, transform: [{ rotate: `${segment.angle}deg` }] }} />;

const colorOf = (kind: EdgeKind, c: Theme["colors"]) => kind === "revise" ? c.statusWarning : c.foregroundMuted, dashOf = (kind: EdgeKind): [number, number] | undefined => kind === "revise" ? [6, 4] : undefined, rest = 0.78;

function Tip({ tip, angle, color, background, opacity, back = 0, active, testID }: { tip: Point; angle: number; color: string; background: string; opacity: number; back?: number; active: boolean; testID?: string }) {
  const length = active ? 12 : 10, half = active ? 7 : 5, radians = angle * Math.PI / 180, x = tip.x - Math.cos(radians) * back, y = tip.y - Math.sin(radians) * back;
  return <View testID={testID} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", left: x - length, top: y - half, width: length, height: half * 2, opacity, transform: [{ translateX: length / 2 }, { rotate: `${angle}deg` }, { translateX: -length / 2 }] }}>
    <View style={{ width: 0, height: 0, borderTopWidth: half, borderBottomWidth: half, borderLeftWidth: length, borderTopColor: background, borderBottomColor: background, borderLeftColor: color }} />
  </View>;
}

/** many: 일이 흐르는 선이 이보다 많으면 선마다 원을 하나만 두고 반짝임도 줄인다. 원은 매 프레임 자바스크립트가 옮기므로 많으면 끌기가 끊긴다. */
const dots = { size: 8, speed: 60, gap: 48, max: 3, many: 8 };
/** 원 하나가 offset만큼 앞에서 출발해 끝에 닿으면 처음으로 돌아가는 길 */
function trackOf(stops: { at: number; x: number; y: number }[], length: number, offset: number) {
  const point = (at: number) => { const next = stops.findIndex(stop => stop.at >= at); if (next <= 0) return stops[Math.max(0, next)]!; const a = stops[next - 1]!, b = stops[next]!, k = (at - a.at) / (b.at - a.at); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
  const wrap = length - offset, keys = [{ t: 0, ...point(offset) }, ...stops.filter(stop => stop.at > offset).map(({ at, x, y }) => ({ t: at - offset, x, y })),
    ...(offset > 0 ? [{ t: wrap + 0.001, x: stops[0]!.x, y: stops[0]!.y }, ...stops.filter(stop => stop.at > 0 && stop.at < offset).map(({ at, x, y }) => ({ t: at + wrap, x, y })), { t: length, ...point(offset) }] : [])];
  return { inputRange: keys.map(key => key.t), x: keys.map(key => key.x), y: keys.map(key => key.y) };
}
/** 선을 따라 도는 원. 되풀이하는 움직임은 useNativeDriver: false여야 PC와 웹에서 멈추지 않는다. */
function Dots({ points, color, edgeId, many, shine }: { points: readonly Point[]; color: string; edgeId: string; many: boolean; shine: Animated.Value }) {
  const shape = points.map(point => `${point.x},${point.y}`).join(" "), travel = useRef(new Animated.Value(0)).current;
  const path = useMemo(() => { const stops: { at: number; x: number; y: number }[] = []; let at = 0; for (const [index, point] of points.entries()) { if (index) { const step = Math.hypot(point.x - points[index - 1]!.x, point.y - points[index - 1]!.y); if (!step) continue; at += step; } stops.push({ at, ...point }); } return { stops, length: at }; }, [shape]);
  useEffect(() => { if (!path.length) return; travel.setValue(0); const run = Animated.loop(Animated.timing(travel, { toValue: path.length, duration: path.length / dots.speed * 1000, easing: t => t, useNativeDriver: false })); run.start(); return () => run.stop(); }, [travel, path]);
  const moves = useMemo(() => !path.length ? [] : Array.from({ length: Math.max(1, Math.min(many ? 1 : dots.max, Math.floor(path.length / dots.gap))) }, (_, index) => { const { inputRange, x, y } = trackOf(path.stops, path.length, index * dots.gap); return [{ translateX: travel.interpolate({ inputRange, outputRange: x, extrapolate: "clamp" }) }, { translateY: travel.interpolate({ inputRange, outputRange: y, extrapolate: "clamp" }) }]; }), [travel, path, many]);
  const Mark = many ? View : Animated.View, half = dots.size / 2, halo = 9, between = (from: number, to: number) => shine.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return <>{moves.map((transform, index) => <Animated.View key={index} testID={`orchestration-dot-${edgeId}-${index}`} pointerEvents="none" style={{ position: "absolute", left: -half, top: -half, width: dots.size, height: dots.size, transform, ...(many ? { opacity: between(0.5, 1) } : {}) }}>
    <Mark style={{ position: "absolute", left: half - halo, top: half - halo, width: halo * 2, height: halo * 2, borderRadius: halo, backgroundColor: color, ...(many ? { opacity: 0.45 } : { opacity: between(0.08, 0.45), transform: [{ scale: between(0.7, 1) }] }) }} />
    <Mark style={{ width: dots.size, height: dots.size, borderRadius: half, backgroundColor: color, ...(many ? {} : { transform: [{ scale: between(0.8, 1.1) }] }) }} /></Animated.View>)}</>;
}

/** 모든 원이 함께 반짝인다. */
function useShine(on: boolean) {
  const shine = useRef(new Animated.Value(0)).current;
  useEffect(() => { if (!on) return; const step = (toValue: number) => Animated.timing(shine, { toValue, duration: 700, useNativeDriver: false }), run = Animated.loop(Animated.sequence([step(1), step(0)])); run.start(); return () => run.stop(); }, [on, shine]);
  return shine;
}
/** 글이 같으면 앞의 값을 준다. */
function useSame<T>(value: T, text: string): T { const last = useRef({ text, value }); if (last.current.text !== text) last.current = { text, value }; return last.current.value; }
/** active: 지금 일이 흐르는 선. moving이 거짓이면(가려졌거나 움직임 줄이기) 색만 바뀐다. 카드의 글만 바뀌었으면 선은 다시 그리지 않는다. */
export function Edges({ theme, edges, active, moving }: { theme: Theme; edges: readonly PlacedEdge[]; active: ReadonlySet<string>; moving: boolean }) {
  return <Lines theme={theme} edges={edges} active={useSame(active, [...active].join())} moving={moving} />;
}
const Lines = memo(function Lines({ theme, edges, active, moving }: { theme: Theme; edges: readonly PlacedEdge[]; active: ReadonlySet<string>; moving: boolean }) {
  const c = theme.colors, drawn = useMemo(() => edges.map(edge => ({ edge, segments: segmentsOf(edge.points, dashOf(edge.kind)), angle: segmentsOf(edge.points).at(-1)?.angle })), [edges]), shine = useShine(moving && active.size > 0);
  return <>{drawn.map(({ edge, segments, angle }) => {
    const tip = edge.points.at(-1), on = active.has(edge.id), color = on ? c.statusSuccess : edge.tentative ? c.foregroundMuted : colorOf(edge.kind, c), opacity = on ? 1 : edge.tentative ? 0.52 : rest;
    return <View key={edge.id} testID={`orchestration-edge-${edge.id}`} pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
      {segments.map((segment, index) => <Bar key={index} segment={segment} color={color} opacity={on && moving ? 0.5 : opacity} />)}
      {!edge.branch && angle !== undefined && tip && (on && edge.label === undefined ? [0, 14] : [0]).map(back => <Tip key={back} tip={tip} angle={angle} back={back} active={on} color={color} background={c.surface0} opacity={opacity} testID={back ? `orchestration-arrow-${edge.id}-second` : `orchestration-arrow-${edge.id}`} />)}
      {!!edge.labelWidth && !!edgeText(edge) && <Text numberOfLines={1} style={{ ...type.caption, position: "absolute", left: edge.labelAt.x, top: edge.labelAt.y, maxWidth: edge.labelWidth, color: on ? c.foreground : c.foregroundMuted, backgroundColor: c.surface0 }}>{edgeText(edge)}</Text>}
      {on && moving && <Dots points={edge.points} color={color} edgeId={edge.id} many={active.size > dots.many} shine={shine} />}
    </View>;
  })}</>;
});

export function Legend({ theme, hidden }: { theme: Theme; hidden: boolean }) {
  const c = theme.colors, item = { flexDirection: "row", alignItems: "center", gap: 4 } as const, word = { ...type.caption, color: c.foregroundMuted };
  return <View accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"} style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: c.surface1 }}>
    {([["맡김, 결과물 전달, 승인", "forward"], ["고칠 것", "revise"]] as const).map(([label, kind]) => <View key={kind} style={item}>
      <View style={{ width: 16, height: 12 }}>{segmentsOf([{ x: 0, y: 6 }, { x: 16, y: 6 }], dashOf(kind)).map((segment, index) => <Bar key={index} segment={segment} color={colorOf(kind, c)} opacity={rest} />)}</View><Text style={word}>{label}</Text></View>)}
    <View style={item}><View style={{ width: 24, height: 14 }}>{[0, 10].map(back => <Tip key={back} tip={{ x: 24, y: 7 }} angle={0} back={back} active={false} color={c.statusSuccess} background={c.surface1} opacity={1} />)}</View><Text style={word}>진행 중</Text></View>
  </View>;
}

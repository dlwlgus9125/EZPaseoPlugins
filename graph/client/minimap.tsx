// 작은 지도. 보이는 자리를 끌거나, 지도의 한 곳을 눌러 옮겨 간다.
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, View } from "react-native";
import type { Plot, Point, Size } from "../shared/shape";
import { Bar, segmentsOf } from "./edges";
import type { Theme } from "./kit/parts";
import { pressSize } from "./kit/style";
import { anchorCamera, fromMap, mapWindow, midpoint, worldPoint, type Camera, type mapFrame } from "./viewport";

const accessibilityMoves = [
  { name: "decrement", label: "왼쪽으로 이동", x: -1, y: 0 },
  { name: "increment", label: "오른쪽으로 이동", x: 1, y: 0 },
  { name: "moveUp", label: "위로 이동", x: 0, y: -1 },
  { name: "moveDown", label: "아래로 이동", x: 0, y: 1 },
];
const accessibilityActions = accessibilityMoves.map(({ name, label }) => ({ name, label }));

export function Minimap({ graph, plot, frame, theme, camera, paintMap, move, commit, onDirection, onFocus, active }: {
  graph: Plot; plot: Size; frame: ReturnType<typeof mapFrame>; theme: Theme;
  camera: { current: Camera }; paintMap: { current: ((camera: Camera) => void) | null };
  move(camera: Camera): void; commit(): void; onDirection(direction: Point): void; onFocus(focused: boolean): void; active: boolean;
}) {
  const c = theme.colors;
  const [focused, setFocused] = useState(false);
  const animated = useRef({
    width: new Animated.Value(0), height: new Animated.Value(0),
    hitX: new Animated.Value(0), hitY: new Animated.Value(0), hitWidth: new Animated.Value(pressSize), hitHeight: new Animated.Value(pressSize),
    relativeX: new Animated.Value(0), relativeY: new Animated.Value(0),
  }).current;
  useEffect(() => {
    const paint = (next: Camera) => {
      const box = mapWindow(next, plot, graph, frame);
      animated.width.setValue(box.width);
      animated.height.setValue(box.height);
      animated.hitX.setValue(box.hitX);
      animated.hitY.setValue(box.hitY);
      animated.hitWidth.setValue(box.hitWidth);
      animated.hitHeight.setValue(box.hitHeight);
      animated.relativeX.setValue(box.x - box.hitX);
      animated.relativeY.setValue(box.y - box.hitY);
    };
    paintMap.current = paint;
    paint(camera.current);
    return () => { paintMap.current = null; };
  }, [animated, camera, frame, graph, paintMap, plot]);
  const origin = useRef(camera.current);
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => active,
    onPanResponderGrant: () => { origin.current = camera.current; },
    onPanResponderMove: (_, { dx, dy }) => move({ ...origin.current,
      x: origin.current.x - dx * origin.current.scale / frame.scale,
      y: origin.current.y - dy * origin.current.scale / frame.scale }),
    onPanResponderRelease: commit, onPanResponderTerminate: commit,
    onPanResponderTerminationRequest: () => false,
  }), [active, camera, commit, frame.scale, move]);
  const jump = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => active,
    onPanResponderGrant: ({ nativeEvent }) => {
      move(anchorCamera(fromMap({ x: nativeEvent.locationX, y: nativeEvent.locationY }, frame),
        midpoint(plot), camera.current.scale, plot, graph));
      commit();
    },
    onPanResponderTerminationRequest: () => false,
  }), [active, camera, commit, frame, graph, move, plot]);
  const lines = useMemo(() => graph.edges.filter(edge => edge.kind !== "revise")
    .flatMap(edge => segmentsOf(edge.points.map(point => ({
      x: frame.x + point.x * frame.scale, y: frame.y + point.y * frame.scale,
    })))), [frame, graph.edges]);
  const center = worldPoint(camera.current, midpoint(plot));
  const position = (value: number, length: number) => Math.round(100 * value / length);
  // 카드의 글만 바뀌었으면 작은 그림은 다시 그리지 않는다.
  const drawing = useMemo(() => <>
    {graph.stages?.map(band => <View key={band.id} style={{
      position: "absolute", left: frame.x + band.x * frame.scale, top: frame.y + band.y * frame.scale,
      width: band.width * frame.scale, height: band.height * frame.scale, borderWidth: 1, borderColor: band.status === "running" ? c.accent : c.border,
      backgroundColor: band.folded ? c.surface2 : c.surface1,
    }} />)}
    {lines.map((segment, index) => <Bar key={index} segment={segment} color={c.border} opacity={0.7} />)}
    {graph.nodes.filter(node => !node.stageRow).map(node => <View key={node.id} style={{
      position: "absolute", left: frame.x + node.x * frame.scale, top: frame.y + node.y * frame.scale,
      width: node.width * frame.scale, height: node.height * frame.scale,
      backgroundColor: node.status === "running" ? c.foreground : c.foregroundMuted, borderRadius: 2,
    }} />)}
  </>, [lines, frame, c, graph.stages?.map(band => [band.id, band.x, band.y, band.width, band.height, band.status, band.folded]).join(), graph.nodes.map(node => [node.id, node.x, node.y, node.width, node.height, node.status === "running"]).join()]);
  return <View testID="orchestration-minimap" {...jump.panHandlers} style={{
    width: frame.width, height: frame.height, borderRadius: 4, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface0,
  }}>
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{ position: "absolute", inset: 0 }}>{drawing}</View>
    <Animated.View {...drag.panHandlers} testID="orchestration-map-window" accessible focusable={active} accessibilityRole="adjustable"
      accessibilityLabel={`보이는 영역 · 가로 ${position(center.x, graph.width)}% · 세로 ${position(center.y, graph.height)}%`}
      accessibilityHint="이동 동작이나 방향키로 보이는 영역을 옮깁니다"
      accessibilityActions={accessibilityActions} onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        const direction = accessibilityMoves.find(action => action.name === actionName);
        if (active && direction) onDirection(direction);
      }}
      onFocus={() => { setFocused(true); onFocus(true); }} onBlur={() => { setFocused(false); onFocus(false); }}
      style={{ position: "absolute", left: animated.hitX, top: animated.hitY, width: animated.hitWidth, height: animated.hitHeight }}>
      <Animated.View pointerEvents="none" style={{
        position: "absolute", left: animated.relativeX, top: animated.relativeY, width: animated.width, height: animated.height,
        borderColor: c.accent, borderWidth: focused ? 3 : 2, borderRadius: 3,
      }} />
    </Animated.View>
  </View>;
}

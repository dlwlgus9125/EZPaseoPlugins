// 선, 화살표, 선에 적는 하는 일, 일이 흐르는 선을 따라가는 원.
import { memo, useEffect, useMemo, useRef } from "react";
import { Animated, Text, View } from "react-native";
import type { Belt, Label, Line, Point } from "../shared/shape";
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
/** 자리는 left와 top이 아니라 transform으로 옮긴다. 브라우저는 left와 top을 화소에 맞춰 반올림해, 짧은 막대를 이은 곡선이 울퉁불퉁해진다. join: 이어지는 막대끼리 겹쳐 꺾인 곳에 틈이 없게 한다. */
export function Bar({ segment, color, opacity = 1, width = 2, join = false }: { segment: Segment; color: string; opacity?: number; width?: number; join?: boolean }) {
  const length = join ? Math.ceil(segment.length + 1) : segment.length;
  return <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: length, height: width, backgroundColor: color, opacity, transform: [{ translateX: segment.x - length / 2 }, { translateY: segment.y - width / 2 }, { rotate: `${segment.angle}deg` }] }} />;
}

const part = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16), full = (color: string) => /^#[0-9a-f]{6}/i.test(color);
/** 두 색을 섞은 불투명한 색. 겹쳐 그은 선이 그 자리만 진해지지 않는다. */
export const blend = (front: string, back: string, share: number) => full(front) && full(back) ? `#${[1, 3, 5].map(at => Math.round(part(front, at) * share + part(back, at) * (1 - share)).toString(16).padStart(2, "0")).join("")}` : front;
export const faded = (color: string, share: number) => full(color) ? `${color.slice(0, 7)}${Math.round(share * 255).toString(16).padStart(2, "0")}` : color;

const colorOf = (line: Pick<Line, "on" | "back" | "soft">, c: Theme["colors"]) => line.on ? blend(c.statusSuccess, c.surface0, 0.7) : blend(c.foregroundMuted, c.surface0, line.back ? 0.5 : line.soft ? 0.56 : 0.78);

/** 선과 화살표. 흐르는 선을 나중에 그려 다른 선에 가려지지 않게 한다. */
export const Lines = memo(function Lines({ theme, lines }: { theme: Theme; lines: readonly Line[] }) {
  const c = theme.colors, drawn = useMemo(() => [...lines].sort((a, b) => Number(a.on) - Number(b.on)).map(line => ({ line, segments: segmentsOf(line.points, line.back ? [6, 4] : undefined) })), [lines]);
  return <>{drawn.map(({ line, segments }) => {
    const color = colorOf(line, c), tip = line.tip;
    return <View key={line.id} testID={`orchestration-edge-${line.id}`} pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
      {segments.map((segment, index) => <Bar key={index} segment={segment} color={color} join={!line.back} />)}
      {tip && <View testID={`orchestration-arrow-${line.id}`} style={{ position: "absolute", left: tip.x - 9, top: tip.y - 5, width: 9, height: 10, transform: [{ translateX: 4.5 }, { rotate: `${tip.angle}deg` }, { translateX: -4.5 }] }}>
        <View style={{ width: 0, height: 0, borderTopWidth: 5, borderBottomWidth: 5, borderLeftWidth: 9, borderTopColor: "transparent", borderBottomColor: "transparent", borderLeftColor: line.on ? c.statusSuccess : color }} /></View>}
    </View>;
  })}</>;
});
/** 선에 적는 말: 그 선 끝의 일이 무엇인지(탐색, 구현)와, 돌아가는 까닭(실패, 재작업) */
export const Labels = memo(function Labels({ theme, labels }: { theme: Theme; labels: readonly Label[] }) {
  const c = theme.colors;
  return <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>{labels.map(label => <Text key={label.id} testID={`graph-line-label-${label.id}`} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ ...type.caption, fontWeight: label.soft ? type.caption.fontWeight : type.label.fontWeight, position: "absolute", left: label.x, top: label.y, width: label.width, textAlign: label.align, color: label.on ? c.statusSuccess : label.soft ? c.foregroundMuted : c.foreground, ...(label.solid ? { backgroundColor: c.surface0 } : {}) }}>{label.text}</Text>)}</View>;
});

const size = 10, speed = 105;
/** 원 하나가 처음에서 끝까지 가고, 닿으면 다시 처음에서 나온다. 되풀이하는 움직임은 useNativeDriver: false여야 PC와 웹에서 멈추지 않는다. */
const Moving = memo(function Moving({ belt, color }: { belt: Belt; color: string }) {
  const travel = useRef(new Animated.Value(0)).current, shape = JSON.stringify(belt);
  useEffect(() => { if (!belt.total) return; travel.setValue(0); const run = Animated.loop(Animated.timing(travel, { toValue: belt.total, duration: belt.total / speed * 1000, easing: t => t, useNativeDriver: false })); run.start(); return () => run.stop(); }, [travel, shape]);
  const moves = useMemo(() => belt.dots.map(({ points, wait }) => {
    const stops = [{ at: 0, ...points[0]! }]; let at = wait; if (wait) stops.push({ at, ...points[0]! });
    points.slice(1).forEach((b, index) => { const a = points[index]!, step = Math.hypot(b.x - a.x, b.y - a.y); if (step) stops.push({ at: at += step, ...b }); });
    const inputRange = stops.map(stop => stop.at), to = (outputRange: number[]) => travel.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
    return stops.length > 1 ? [{ translateX: to(stops.map(stop => stop.x)) }, { translateY: to(stops.map(stop => stop.y)) }] : undefined;
  }), [travel, shape]);
  return <>{moves.map((transform, index) => transform && <Animated.View key={index} testID={`orchestration-dot-${belt.id}-${index}`} pointerEvents="none" style={{ position: "absolute", left: -size / 2, top: -size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color, boxShadow: `0px 0px 10px 2px ${faded(color, 0.8)}`, transform }} />)}</>;
}, (a, b) => a.color === b.color && JSON.stringify(a.belt) === JSON.stringify(b.belt));
export const Belts = ({ theme, belts }: { theme: Theme; belts: readonly Belt[] }) => <>{belts.map(belt => <Moving key={belt.id} belt={belt} color={theme.colors.statusSuccess} />)}</>;

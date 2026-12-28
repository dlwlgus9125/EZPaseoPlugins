// 노드 카드 하나와, 끝난 노드를 모은 줄.
import { memo, useRef } from "react";
import { Animated, Platform, Pressable, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { isHeaded, isTight } from "../shared/lines";
import { live, noteOf, type Badge, type Box, type Node, type PlacedNode, type Status } from "../shared/shape";
import { blend, faded } from "./edges";
import { StatusDot, type Theme } from "./kit/parts";
import { ChoiceMark, SelectionTint } from "./kit/selection";
import { pressTarget, radius, type } from "./kit/style";
import { colorOf, iconOf } from "./look";

const words: Record<Status, string> = { waiting: "시작 예정", running: "실행 중", complete: "완료", failed: "실패", skipped: "생략" };
/** 실행 중이지만 허락이나 답, 확인을 기다리는 카드는 "대기 중"이다. 무엇을 기다리는지는 아래 한 줄에 적힌다. */
export const wordOf = (node: Node, asked: boolean) => node.word ?? (node.status === "waiting" && asked ? "결정 대기" : node.status === "running" && node.still ? "대기 중" : words[node.status]);
const retried = (node: Node) => node.retry ? `재작업 ${node.retry}회` : undefined;
export const nodeLabel = (node: Node, asked: boolean) => node.members && node.members.length > 1 ? `완료 줄 · ${node.title} · ${node.members.length}개` : [node.number, node.badge?.name ?? node.role, node.title, wordOf(node, asked)].filter(Boolean).join(" · ");
/** 맨 위 대화의 카드가 한 줄로 낮아졌을 때도 알려야 하는 것 */
const urgent = (node: Node) => !!node.warn || node.status === "failed";

/** 붙은 지침을 알리는 가면. 웹과 PC에서는 마우스를 올리면 이름과 설명이 뜨고, 휴대폰에서는 카드를 눌러 상세에서 본다. */
export interface Hint { node: Node; x: number; y: number; height: number }
function Mask({ node, theme, onHint, onOpen }: { node: Node; theme: Theme; onHint(hint: Hint | null): void; onOpen?(): void }) {
  const at = useRef<View>(null), icon = <Icon name="Drama" size={14} color={theme.colors.foregroundMuted} />; if (!node.traits) return null;
  if (Platform.OS !== "web" || !onOpen) return <View style={{ paddingHorizontal: 4 }}>{icon}</View>;
  return <Pressable ref={at} testID={`graph-traits-${node.id}`} focusable={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={onOpen} onHoverOut={() => onHint(null)}
    onHoverIn={() => at.current?.measureInWindow((x, y, _width, height) => onHint({ node, x, y, height }))} style={state => ({ paddingHorizontal: 4, paddingVertical: 1, borderRadius: 6, backgroundColor: (state as { hovered?: boolean }).hovered ? theme.colors.border : "transparent" })}>{icon}</Pressable>;
}
const Who = ({ badge, theme, limit, muted }: { badge: Badge; theme: Theme; limit: number; muted: boolean }) => { const c = theme.colors, icon = iconOf(badge); return <>
  {icon && <Icon name={icon} size={14} color={colorOf(badge, c)} />}<Text numberOfLines={1} maxFontSizeMultiplier={limit} style={{ ...type.caption, color: muted ? c.foregroundMuted : c.foreground, flexShrink: 1 }}>{badge.name}</Text></>; };

function DoneRow({ theme, node, left, top, dim, selected, focused }: { theme: Theme; node: PlacedNode; left: number; top: number; dim: boolean; selected: boolean; focused: boolean }) {
  const c = theme.colors, small = { ...type.caption, color: c.foregroundMuted, flexShrink: 0 }, strong = dim ? c.foregroundMuted : c.foreground, ring = dim ? blend(c.statusSuccess, c.surface0, 0.4) : c.statusSuccess;
  return <View pointerEvents="none" style={{ position: "absolute", left, top, width: node.width, height: node.height, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 10, paddingRight: 14, borderRadius: radius.pill, backgroundColor: selected ? c.surface2 : c.surface0, borderWidth: selected ? 2 : 1, borderColor: ring, ...(focused ? { outlineStyle: "solid", outlineWidth: 2, outlineColor: c.foreground } : {}) }}>
    <View style={{ flexShrink: 0 }}><Icon name="CircleCheck" size={18} color={ring} /></View>
    {node.number && <Text numberOfLines={1} style={{ ...type.label, color: strong, flexShrink: 0 }}>{node.number}</Text>}
    <Text testID="orchestration-node-title" numberOfLines={1} style={{ ...type.label, color: strong, flexShrink: 1 }}>{node.title}</Text>
    {node.members!.length > 1 && <Text numberOfLines={1} style={small}>{node.members!.length}개</Text>}
    {node.spent && <Text numberOfLines={1} style={{ ...small, marginLeft: "auto", paddingLeft: 4 }}>{node.spent}</Text>}
  </View>;
}

function frameOf(node: Node, asked: boolean, c: Theme["colors"]): { color: string; width: number; line: "solid" | "dashed" | "dotted" } {
  const edge = blend(c.foregroundMuted, c.surface0, 0.52);
  if (live(node)) return { color: c.statusSuccess, width: 2, line: "solid" };
  if (node.status === "failed") return { color: c.statusDanger, width: 2, line: "solid" };
  if (node.warn || asked) return { color: c.statusWarning, width: 2, line: asked ? "dashed" : "solid" };
  return { color: edge, width: 1, line: node.status === "waiting" ? "dashed" : node.status === "skipped" ? "dotted" : "solid" };
}

interface CardProps {
  node: PlacedNode; /** 손가락으로 누를 수 있게 넓힌 자리. 멀리서 보면 카드보다 크다 */ target: Box; theme: Theme; onOpen?(): void; onFocus(event: unknown): void; onBlur(): void; onHint(hint: Hint | null): void; control(view: View | null): void; focused: boolean; selected: boolean; /** 일하는 카드가 함께 밝아졌다 어두워진다. 움직이지 않을 때는 밝은 채로 둔다 */ glow?: Animated.Value; dimmed: boolean; /** 앞일이 끝나 사용자의 답만 남았다 */ asked: boolean;
}
const shown = ["node", "theme", "focused", "selected", "glow", "dimmed", "asked"] as const, sides = ["x", "y", "width", "height"] as const;
/** 보이는 것이 그대로면 다시 그리지 않는다. 부르는 함수는 늘 새로 오지만 하는 일은 같다. */
export const NodeCard = memo(Card, (a, b) => shown.every(key => a[key] === b[key]) && sides.every(key => a.target[key] === b.target[key]) && !a.onOpen === !b.onOpen);
function Card({ node, target, theme, onOpen, onFocus, onBlur, onHint, control, focused, selected, glow, dimmed, asked }: CardProps) {
  const c = theme.colors, word = wordOf(node, asked), lead = node.kind === "lead", running = live(node), waiting = node.status === "waiting" || node.status === "skipped", dim = dimmed && node.status === "complete", quiet = dim || waiting && !asked, strong = quiet ? c.foregroundMuted : c.foreground;
  const w = node.width, h = node.height, left = node.x - target.x, top = node.y - target.y, frame = frameOf(node, asked, c), slim = lead && h < 96, tight = !lead && isTight(w), note = lead ? (slim ? urgent(node) : node.status !== "complete") ? node.activity : undefined : noteOf(node);
  const face = dim || waiting ? c.surface0 : running || lead ? c.surface2 : c.surface1, dot = node.status === "complete" ? c.statusSuccess : node.status === "failed" ? c.statusDanger : asked || node.warn ? c.statusWarning : c.foregroundMuted;
  const caption = { ...type.caption, color: c.foregroundMuted }, right = [lead ? undefined : retried(node), node.spent].filter(Boolean).join(" · "), heads = !lead && isHeaded(node), foot = lead ? !slim && !note && !!node.spent : !!(node.badge && !heads || right || node.traits), lines = node.titleLines;
  // 글자를 크게 쓰는 휴대폰에서도 카드 밖으로 넘치지 않을 만큼만 키운다.
  const limit = Math.max(1, (h - 12) / (type.label.lineHeight * (1 + lines) + type.caption.lineHeight * ((foot ? 1 : 0) + (note ? 1 : 0) + (tight ? 1 : 0)) + 4));
  // 카드가 좁으면 늘 있는 상태의 낱말은 아이콘으로만 보인다. 봐야 하는 상태는 낱말까지 적는다.
  const brief = !tight && w < 236 && !node.word && !asked && node.status !== "failed" && node.status !== "skipped";
  const meta = node.meta && <Text testID="graph-node-meta" numberOfLines={1} maxFontSizeMultiplier={limit} style={{ ...caption, flexShrink: 1 }}>{node.meta}</Text>;
  const content = node.members ? <DoneRow theme={theme} node={node} left={left} top={top} dim={dim} selected={selected} focused={focused} />
    : <View pointerEvents="box-none" style={{ position: "absolute", left, top, width: w, height: h, justifyContent: "center", gap: 2, paddingHorizontal: tight ? 10 : 12, borderRadius: radius.control, backgroundColor: selected ? c.surface0 : face, ...(running ? { boxShadow: `0px 0px 8px 0px ${faded(c.statusSuccess, 0.45)}` } : {}), ...(focused ? { outlineStyle: "solid", outlineWidth: 2, outlineColor: c.foreground } : {}) }}>
      {running && <Animated.View pointerEvents="none" testID="orchestration-node-glow" style={{ position: "absolute", inset: 0, borderRadius: radius.control, boxShadow: `0px 0px 20px 4px ${faded(c.statusSuccess, 0.75)}`, opacity: glow ?? 1 }} />}
      <View pointerEvents="none" testID="orchestration-node-frame" style={{ position: "absolute", inset: 0, borderRadius: radius.control, borderWidth: frame.width, borderStyle: frame.line, borderColor: dim ? blend(frame.color, c.surface0, 0.5) : frame.color }} />
      {selected && <SelectionTint theme={theme} />}
      <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 20 }}>
        {lead && node.badge && <><Icon name={iconOf(node.badge) ?? "Compass"} size={14} color={colorOf(node.badge, c)} /><Text numberOfLines={1} maxFontSizeMultiplier={limit} style={{ ...type.label, color: strong, flexShrink: 0 }}>{node.badge.name}</Text></>}
        {node.number && <Text maxFontSizeMultiplier={limit} style={{ ...type.label, color: strong, flexShrink: 0 }}>{node.number}</Text>}
        {!tight && meta}
        {heads && <Who badge={node.badge!} theme={theme} limit={limit} muted={quiet} />}
        {lead && <Mask node={node} theme={theme} onHint={onHint} onOpen={onOpen} />}
        <View pointerEvents="none" style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: "auto", flexShrink: 0 }}>
          {running && !node.word ? <Icon name="Play" size={13} color={strong} /> : <StatusDot color={dot} />}
          {!brief && <Text numberOfLines={1} maxFontSizeMultiplier={limit} style={{ ...type.caption, color: strong }}>{word}</Text>}
          {selected && <ChoiceMark theme={theme} checked />}
        </View>
      </View>
      {tight && meta}
      <Text testID="orchestration-node-title" numberOfLines={lines} maxFontSizeMultiplier={limit} style={{ ...type.label, color: strong }}>{node.title}</Text>
      {foot && <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {!lead && !heads && node.badge && <Who badge={node.badge} theme={theme} limit={limit} muted={quiet} />}
        {!lead && <Mask node={node} theme={theme} onHint={onHint} onOpen={onOpen} />}
        {!!right && <Text testID="graph-node-spent" numberOfLines={1} maxFontSizeMultiplier={limit} style={{ ...caption, flexShrink: 0, ...(node.badge && !lead && !heads ? { marginLeft: "auto" } : {}) }}>{right}</Text>}
      </View>}
      {note && <Text testID="graph-node-line" numberOfLines={1} maxFontSizeMultiplier={limit} style={node.warn ? { ...caption, color: c.statusWarning } : caption}>{note}</Text>}
    </View>;
  const position = { position: "absolute", left: target.x, top: target.y, width: target.width, height: target.height } as const;
  if (!onOpen) return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={position}>{content}</View>;
  const said = node.members ? [nodeLabel(node, asked)] : [nodeLabel(node, asked), node.meta, retried(node), node.spent, note, node.traits && `적용된 지침 ${node.traits.map(one => one.name).join(", ")}`];
  return <Pressable accessibilityRole="button" accessibilityLabel={said.filter(Boolean).join(" · ")} accessibilityState={{ selected }} ref={control} focusable onFocus={onFocus} onBlur={onBlur} onPress={onOpen} testID={`orchestration-node-${node.kind}-${node.id}`}
    style={({ pressed }) => ({ ...pressTarget, ...position, opacity: pressed ? 0.75 : 1 })}>{content}</Pressable>;
}

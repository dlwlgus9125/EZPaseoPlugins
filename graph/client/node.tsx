// 노드 카드 하나와, 접힌 완료 노드를 그리는 줄.
import { memo } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { doneRowTime, type Box, type Node, type PlacedNode, type Status, type Todo } from "../shared/shape";
import { Bar, segmentsOf } from "./edges";
import { StatusDot, type Theme } from "./kit/parts";
import { ChoiceMark, SelectionTint } from "./kit/selection";
import { pressTarget, radius, type } from "./kit/style";

export const words: Record<Status, string> = { waiting: "시작 예정", running: "실행 중", complete: "완료", failed: "실패", skipped: "생략" };
const icons: Record<string, string> = { lead: "Workflow", userDecision: "UserRound" };
const wordOf = (node: Node, asked: boolean) => node.word ?? (node.status === "waiting" && asked ? "결정 대기" : words[node.status]);
const doneLabel = (node: Node) => `완료 줄 · ${node.number ? `${node.number} ` : ""}${node.title} · ${node.members!.length}개`;
export const nodeLabel = (node: Node, asked: boolean) => node.stageRow ? doneLabel(node) : [node.number, node.role, node.title, wordOf(node, asked)].filter(Boolean).join(" · ");

function frameOf(status: Status, asked: boolean, c: Theme["colors"]): { color: string; width: number; line: "solid" | "dashed" | "dotted"; inner?: string } {
  if (status === "running") return { color: c.foreground, width: 2, line: "solid", inner: c.accent };
  if (status === "failed") return { color: c.statusDanger, width: 2, line: "solid" };
  if (status === "complete") return { color: c.foregroundMuted, width: 1, line: "solid" };
  if (status === "skipped") return { color: c.foregroundMuted, width: 1, line: "dotted" };
  return asked ? { color: c.statusWarning, width: 2, line: "dashed" } : { color: c.foregroundMuted, width: 1, line: "dashed" };
}
/** 지금 하는 것 둘레의 셋까지 */
function todoWindow(items: readonly Todo[]) {
  const current = items.findIndex(item => item.status === "in_progress"), focus = current >= 0 ? current : Math.max(0, items.findIndex(item => item.status !== "completed")), start = Math.max(0, Math.min(focus - 1, items.length - 3)), shown = items.slice(start, start + 3);
  return { shown, done: items.filter(item => item.status === "completed").length, total: items.length, more: items.length - shown.length };
}

function DoneRow({ theme, node, left, top, titleStyle, dim, selected, focused, staged }: { theme: Theme; node: PlacedNode; left: number; top: number; titleStyle: object; dim: boolean; selected: boolean; focused: boolean; staged: boolean }) {
  const c = theme.colors, small = { ...type.caption, color: c.foregroundMuted, flexShrink: 0 }, spent = doneRowTime(node, staged);
  return <View pointerEvents="none" style={{ position: "absolute", left, top, width: node.width, height: node.height, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 10, paddingRight: 14, borderRadius: radius.pill, backgroundColor: selected ? c.surface2 : c.surface0, borderWidth: selected ? 2 : 1, borderColor: c.statusSuccess, opacity: dim ? 0.4 : 1, ...(focused ? { outlineStyle: "solid", outlineWidth: 2, outlineColor: c.foreground } : {}) }}>
    <View style={{ flexShrink: 0 }}><Icon name="CircleCheck" size={18} color={c.statusSuccess} /></View>
    {node.number && <Text numberOfLines={1} style={{ ...type.label, color: c.foreground, flexShrink: 0 }}>{node.number}</Text>}
    <Text testID="orchestration-node-title" numberOfLines={staged ? 2 : 1} maxFontSizeMultiplier={staged ? 1.15 : undefined} style={{ ...titleStyle, flex: undefined, flexShrink: 1, ...(staged ? { lineHeight: 18 } : {}) }}>{node.title}</Text>
    {node.members!.length > 1 && <Text numberOfLines={1} style={small}>{node.members!.length}개</Text>}
    {spent && <Text numberOfLines={1} style={{ ...small, marginLeft: "auto", paddingLeft: 4 }}>{spent}</Text>}
  </View>;
}

interface CardProps {
  node: PlacedNode; /** 손가락으로 누를 수 있게 넓힌 자리. 멀리서 보면 카드보다 크다 */ target: Box; theme: Theme; onOpen?(): void; onFocus(event: unknown): void; onBlur(): void; control(view: View | null): void; focused: boolean; selected: boolean; pulse?: Animated.Value; dimmed: boolean; /** 앞일이 끝나 사용자의 답만 남았다 */ asked: boolean; staged: boolean;
}
const shown = ["node", "theme", "focused", "selected", "pulse", "dimmed", "asked", "staged"] as const, sides = ["x", "y", "width", "height"] as const;
/** 보이는 것이 그대로면 다시 그리지 않는다. 부르는 함수는 늘 새로 오지만 하는 일은 같다. */
export const NodeCard = memo(Card, (a, b) => shown.every(key => a[key] === b[key]) && sides.every(key => a.target[key] === b.target[key]) && !a.onOpen === !b.onOpen);
function Card({ node, target, theme, onOpen, onFocus, onBlur, control, focused, selected, pulse, dimmed, asked, staged }: CardProps) {
  const c = theme.colors, word = wordOf(node, asked), running = node.status === "running", dim = dimmed && node.status === "complete", strong = dim || node.blocked ? c.foregroundMuted : c.foreground;
  const dot = node.status === "complete" ? c.statusSuccess : node.status === "failed" ? c.statusDanger : asked ? c.statusWarning : c.foregroundMuted, face = dim ? c.surface0 : running || node.kind === "lead" ? c.surface2 : c.surface1;
  const frame = frameOf(node.status, asked, c), faint = dim ? 0.33 : 1, hexagon = node.kind === "judgment", size = 14, icon = icons[node.kind], todos = node.todos && !node.warn && !(staged && node.still) ? todoWindow(node.todos) : undefined, activity = node.choice ? `고른 답 · ${node.choice}` : node.activity;
  const caption = { ...type.caption, color: c.foregroundMuted }, titleStyle = { ...type.label, color: strong, flex: 1, ...(node.status === "complete" && !(staged && node.kind === "lead") ? { textDecorationLine: "line-through" as const } : {}) };
  const titleLines = staged && !todos ? 2 : 1, lines = [type.label.lineHeight, titleLines * type.label.lineHeight, ...(todos ? [type.caption.lineHeight * todos.shown.length] : activity ? [type.caption.lineHeight] : [])], limit = Math.max(1, (node.height - 12 - 2 * (lines.length - 1)) / lines.reduce((sum, line) => sum + line, 0));
  const play = <Icon name="Play" size={16} color={strong} />, w = node.width, h = node.height, left = node.x - target.x, top = node.y - target.y;
  const content = node.stageRow ? (selected || focused) && <View pointerEvents="none" style={{ position: "absolute", left, top, width: w, height: h, borderRadius: radius.control, borderWidth: 2, borderColor: selected ? c.accent : c.foreground }} />
    : node.members ? <DoneRow theme={theme} node={node} left={left} top={top} titleStyle={titleStyle} dim={dim} selected={selected} focused={focused} staged={staged} />
    : <View pointerEvents="none" style={{ position: "absolute", left, top, width: w, height: h, paddingHorizontal: hexagon ? 22 : 12, justifyContent: "center", gap: 2, ...(focused ? { outlineStyle: "solid", outlineWidth: 2, outlineColor: c.foreground } : {}), ...(hexagon ? {} : { borderRadius: radius.control, backgroundColor: selected ? c.surface0 : face }) }}>
      {hexagon ? <>
        <View pointerEvents="none" style={{ position: "absolute", inset: 0, flexDirection: "row" }} testID="orchestration-judgment-shape">
          <View style={{ width: 0, height: 0, borderTopWidth: h / 2, borderBottomWidth: h / 2, borderTopColor: c.surface0, borderBottomColor: c.surface0, borderRightWidth: size, borderRightColor: face }} />
          <View style={{ flex: 1, backgroundColor: face }} />
          <View style={{ width: 0, height: 0, borderTopWidth: h / 2, borderBottomWidth: h / 2, borderTopColor: c.surface0, borderBottomColor: c.surface0, borderLeftWidth: size, borderLeftColor: face }} />
        </View>
        <View pointerEvents="none" testID="orchestration-node-frame" style={{ position: "absolute", inset: 0 }}>
          {segmentsOf([{ x: 0, y: h / 2 }, { x: size, y: 0 }, { x: w - size, y: 0 }, { x: w, y: h / 2 }, { x: w - size, y: h }, { x: size, y: h }, { x: 0, y: h / 2 }], frame.line === "solid" ? undefined : frame.line === "dotted" ? [2, 3] : [6, 4]).map((segment, index) => <Bar key={index} segment={segment} color={frame.color} width={frame.width} opacity={faint} />)}</View>
      </> : <>
        <View pointerEvents="none" testID="orchestration-node-frame" style={{ position: "absolute", inset: 0, borderRadius: radius.control, borderWidth: frame.width, borderStyle: frame.line, borderColor: frame.color, opacity: faint }} />
        {frame.inner && <View pointerEvents="none" testID="orchestration-node-inner-frame" style={{ position: "absolute", inset: 4, borderRadius: radius.control - 3, borderWidth: 1, borderColor: frame.inner }} />}
        {selected && <SelectionTint theme={theme} />}
      </>}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {icon && <Icon name={icon} size={14} color={c.foregroundMuted} />}
        {node.number && <Text maxFontSizeMultiplier={limit} style={{ ...type.label, color: strong }}>{node.number}</Text>}
        <Text maxFontSizeMultiplier={limit} style={{ ...caption, flex: 1 }} numberOfLines={1}>{node.retry === undefined && running && node.row?.fails.length ? [node.role, "재실행"].filter(Boolean).join(" · ") : node.role}</Text>
        {!!node.retry && <Text maxFontSizeMultiplier={limit} style={caption}>다시 {node.retry}</Text>}
        {running && !node.word ? pulse ? <Animated.View testID="orchestration-current-pulse" style={{ opacity: pulse }}>{play}</Animated.View> : play : <StatusDot color={dot} />}
        <Text numberOfLines={1} maxFontSizeMultiplier={limit} style={{ ...type.caption, color: strong }}>{word}</Text>
        {selected && <ChoiceMark theme={theme} checked />}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text testID="orchestration-node-title" numberOfLines={titleLines} maxFontSizeMultiplier={limit} style={titleStyle}>{node.title}</Text>
        {todos && <Text numberOfLines={1} maxFontSizeMultiplier={limit} style={caption}>할 일 {todos.done}/{todos.total}</Text>}
      </View>
      {todos ? <View testID="orchestration-node-todos">{todos.shown.map((item, index) => <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 12, alignItems: "center" }}>{item.status === "completed" ? <Icon name="Check" size={12} color={c.statusSuccess} /> : item.status === "in_progress" ? <Icon name="Play" size={10} color={c.foreground} />
          : <View testID="orchestration-todo-pending" style={{ width: 8, height: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: c.foregroundMuted }} />}</View>
        <Text numberOfLines={1} maxFontSizeMultiplier={limit} style={{ ...type.caption, flex: 1, color: item.status === "in_progress" ? c.foreground : c.foregroundMuted }}>{item.text}</Text>
        {todos.more > 0 && index === todos.shown.length - 1 && <Text numberOfLines={1} maxFontSizeMultiplier={limit} style={caption}>외 {todos.more}</Text>}
      </View>)}</View> : activity ? <Text testID="graph-node-line" numberOfLines={1} maxFontSizeMultiplier={limit} style={node.warn ? { ...caption, color: c.statusWarning } : caption}>{activity}</Text> : null}
    </View>;
  const position = { position: "absolute", left: target.x, top: target.y, width: target.width, height: target.height } as const;
  if (!onOpen) return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={position}>{content}</View>;
  const said = todos ? [`할 일 ${todos.done}/${todos.total}`, ...todos.shown.filter(item => item.status === "in_progress").map(item => item.text)].join(" · ") : activity;
  return <Pressable accessibilityRole="button" accessibilityLabel={node.members && node.members.length > 1 ? doneLabel(node) : [nodeLabel(node, asked), node.retry ? `다시 ${node.retry}` : null, said].filter(Boolean).join(" · ")}
    accessibilityState={{ selected }} ref={control} focusable onFocus={onFocus} onBlur={onBlur} onPress={onOpen} testID={`orchestration-node-${node.kind}-${node.id}`} style={({ pressed }) => ({ ...pressTarget, ...position, opacity: pressed ? 0.75 : 1 })}>{content}</Pressable>;
}

// 그림 위의 켜고 끄는 단추 셋과 배율 단추.
import { ScrollView, Text, View } from "react-native";
import { doneCount } from "../shared/fold";
import type { GraphView, Node } from "../shared/shape";
import type { Theme } from "./kit/parts";
import { Press } from "./kit/press";
import { pressTarget, radius, space, type } from "./kit/style";

const toggles = [["dim", "완료 흐리게"], ["folded", "완료 접기"], ["horizontal", "가로 정렬"]] as const;

export function ViewToggles({ theme, view, nodes, onChange }: { theme: Theme; view: GraphView; nodes: readonly Node[]; onChange(view: GraphView): void }) {
  const c = theme.colors;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} testID="graph-view" style={{ flex: 1, minWidth: 0 }} contentContainerStyle={{ alignItems: "center", gap: 6 }}>
    {toggles.map(([key, label]) => { const on = view[key]; return <Press key={key} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={() => onChange({ ...view, [key]: !on })} pressedColor={c.surface2} focusColor={c.foreground}
      style={{ outlineOffset: -2 }} face={{ ...pressTarget, minWidth: 0, justifyContent: "center", borderRadius: radius.pill }}><View style={{ height: 30, justifyContent: "center", paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? c.statusSuccess : c.border, backgroundColor: c.surface1 }}>
        <Text style={{ ...type.label, color: on ? c.statusSuccess : c.foreground }}>{label}</Text></View></Press>; })}
    <Text testID="graph-done" style={{ ...type.caption, color: c.foregroundMuted, paddingHorizontal: space[8] }}>{doneCount(nodes)}</Text>
  </ScrollView>;
}

export function ZoomTools({ theme, items }: { theme: Theme; items: { label: string; name: string; disabled?: boolean; expanded?: boolean; onPress(): void }[] }) {
  const c = theme.colors;
  return <View style={{ flexDirection: "row", alignItems: "center" }}>
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: (pressTarget.minHeight - 30) / 2, height: 30, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border }} />
    {items.map((one, index) => <Press key={one.name} accessibilityRole="button" accessibilityLabel={one.name} accessibilityState={{ disabled: !!one.disabled, ...(one.expanded === undefined ? {} : { expanded: one.expanded }) }} disabled={one.disabled} onPress={one.onPress} pressedColor={c.surface2} focusColor={c.foreground}
      face={{ ...pressTarget, minWidth: 36, justifyContent: "center", alignItems: "center" }}><View style={{ height: 18, justifyContent: "center", alignItems: "center", minWidth: 36, paddingHorizontal: 10, borderLeftWidth: index ? 1 : 0, borderColor: c.border }}><Text style={{ ...type.label, color: one.disabled ? c.foregroundMuted : c.foreground }}>{one.label}</Text></View></Press>)}
  </View>;
}

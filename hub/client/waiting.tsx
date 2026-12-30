// 첫 화면의 목록과 띠, 비서로 돌아가는 단추. 목록은 그 대화로 가는 입구라 질문의 사본이나 답 단추를 두지 않는다.
import { Text, View } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Press } from "./kit/press";
import { SelectionTint } from "./kit/selection";
import { pressTarget, radius, space, type, weight } from "./kit/style";
import { Glyph } from "./ring/glyph";

type Theme = PluginScreenProps["theme"];
export interface ListRow { key: string; agentId: string; title: string; label: string; command?: string }

/** 제목 한 줄과 그 아래 틈 */
export const LIST_HEAD = 16 + space[8];
/** 줄이 없으면 자리도 없다. 자리가 모자라면 안에서 밀되, 첫 줄은 글이 다 보이게 그만큼은 줄이지 않는다. */
export function List({ theme, name, title, rows, selectedId, first, onFirst, onOpen }: { theme: Theme; name: string; /** 잰 첫 줄의 높이 */ first: number; onFirst(height: number): void; title: string; rows: readonly ListRow[]; selectedId: string | null; onOpen(agentId: string): void }) {
  const c = theme.colors; if (!rows.length) return null;
  return <View testID={name} style={{ alignSelf: "stretch", flexShrink: 1, minHeight: LIST_HEAD + first, gap: space[8] }}>
    <Text accessibilityRole="header" style={{ ...type.caption, fontWeight: weight.strong, color: c.foregroundMuted }}>{title}</Text>
    <ScrollView style={{ flexGrow: 0, margin: -2 }} contentContainerStyle={{ gap: space[8], padding: 2 }}>{rows.map((row, index) => {
      const selected = row.agentId === selectedId;
      return <View key={row.key} onLayout={index ? undefined : ({ nativeEvent: { layout } }) => onFirst(layout.height)}><Press testID={`${name}-row`} accessibilityRole="button" accessibilityLabel={`${row.title}. ${row.label}. 대화 열기`} accessibilityState={{ selected }} onPress={() => onOpen(row.agentId)} pressedColor={c.surface2} focusColor={c.foreground}
        face={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[8], paddingHorizontal: space[12], overflow: "hidden", borderRadius: radius.card, borderWidth: 1, borderColor: selected ? c.accent : c.border, backgroundColor: c.surface1 }}>
        {selected && <SelectionTint theme={theme} />}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={2} style={{ ...type.body, fontWeight: weight.strong, color: c.foreground }}>{row.title}</Text>
          <Text numberOfLines={1} style={{ ...type.caption, color: c.foregroundMuted }}>{row.label}</Text>
          {row.command ? <Text numberOfLines={1} style={{ ...type.caption, color: c.foregroundMuted }}>{row.command}</Text> : null}
        </View>
        <Glyph name="chevronRight" color={c.foregroundMuted} size={18} />
      </Press></View>; })}</ScrollView>
  </View>;
}

/** 휴대폰 첫 화면의 한 줄. 답할 것이 있으면 결재함으로 가고, 없으면 진행 중인 목록을 편다. */
export function WaitingBar({ theme, waiting, running, open, direct, onPress }: { theme: Theme; waiting: number; running: number; open: boolean; direct: boolean; onPress(): void }) {
  const c = theme.colors, label = [waiting ? `답할 것 ${waiting}` : null, running ? `진행 중 ${running}` : null].filter(Boolean).join(" · ");
  return <Press testID="waiting-bar" accessibilityRole="button" accessibilityLabel={label} accessibilityState={direct ? undefined : { expanded: open }} onPress={onPress} pressedColor={c.surface2} focusColor={c.foreground}
    face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[16], borderBottomWidth: 1, borderColor: c.border }}>
    <Text numberOfLines={1} style={{ ...type.label, flex: 1, color: c.foreground }}>{label}</Text>
    <View style={{ transform: [{ rotate: direct ? "0deg" : open ? "-90deg" : "90deg" }] }}><Glyph name="chevronRight" color={c.foregroundMuted} size={18} /></View>
  </Press>;
}

/** 채널이 보이지 않는 머리에 두는, 고른 채널로 돌아가는 단추 */
export function ToSecretary({ theme, name, onPress }: { theme: Theme; name: string; onPress(): void }) {
  const c = theme.colors;
  return <Press accessibilityRole="button" accessibilityLabel={name} onPress={onPress} pressedColor={c.surface2} focusColor={c.foreground}
    face={{ ...pressTarget, maxWidth: 160, justifyContent: "center", paddingHorizontal: space[12], borderRadius: radius.pill, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface0 }}><Text numberOfLines={1} style={{ ...type.label, color: c.foreground }}>{name}</Text></Press>;
}

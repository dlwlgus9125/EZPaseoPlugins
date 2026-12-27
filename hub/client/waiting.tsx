// 첫 화면의 목록과, 같은 틀에서 연 대화의 머리줄. 목록은 그 대화로 가는 입구라 질문의 사본이나 답 단추를 두지 않는다.
import { useState } from "react";
import { Text, View } from "react-native";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Press } from "./kit/press";
import { SelectionTint } from "./kit/selection";
import { pressTarget, radius, space, type, weight } from "./kit/style";
import { Glyph } from "./ring/glyph";

type Theme = PluginScreenProps["theme"];
export interface ListRow { key: string; agentId: string; title: string; label: string; command?: string }

/** 줄이 없으면 자리도 없다. */
export function List({ theme, name, title, rows, selectedId, onOpen }: { theme: Theme; name: string; title: string; rows: readonly ListRow[]; selectedId: string | null; onOpen(agentId: string): void }) {
  const c = theme.colors; if (!rows.length) return null;
  return <View testID={name} style={{ alignSelf: "stretch", flexShrink: 1, minHeight: 0, gap: space[8] }}>
    <Text accessibilityRole="header" style={{ ...type.caption, fontWeight: weight.strong, color: c.foregroundMuted }}>{title}</Text>
    <ScrollView style={{ flexGrow: 0, margin: -2 }} contentContainerStyle={{ gap: space[8], padding: 2 }}>{rows.map(row => {
      const selected = row.agentId === selectedId;
      return <Press key={row.key} testID={`${name}-row`} accessibilityRole="button" accessibilityLabel={`${row.title}. ${row.label}. 대화 열기`} accessibilityState={{ selected }} onPress={() => onOpen(row.agentId)} pressedColor={c.surface2} focusColor={c.foreground}
        face={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[8], paddingHorizontal: space[12], overflow: "hidden", borderRadius: radius.card, borderWidth: 1, borderColor: selected ? c.accent : c.border, backgroundColor: c.surface1 }}>
        {selected && <SelectionTint theme={theme} />}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={2} style={{ ...type.body, fontWeight: weight.strong, color: c.foreground }}>{row.title}</Text>
          <Text numberOfLines={1} style={{ ...type.caption, color: c.foregroundMuted }}>{row.label}</Text>
          {row.command ? <Text numberOfLines={1} style={{ ...type.caption, color: c.foregroundMuted }}>{row.command}</Text> : null}
        </View>
        <Glyph name="chevronRight" color={c.foregroundMuted} size={18} />
      </Press>; })}</ScrollView>
  </View>;
}

/** 휴대폰 첫 화면에서 목록을 접어 둔 한 줄 */
export function WaitingBar({ theme, waiting, running, open, onToggle }: { theme: Theme; waiting: number; running: number; open: boolean; onToggle(): void }) {
  const c = theme.colors, label = [waiting ? `답을 기다리는 대화 ${waiting}건` : null, running ? `진행 중 ${running}건` : null].filter(Boolean).join(" · ");
  return <Press testID="waiting-bar" accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={onToggle} pressedColor={c.surface2} focusColor={c.foreground}
    face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[16], borderBottomWidth: 1, borderColor: c.border }}>
    <Text numberOfLines={1} style={{ ...type.label, flex: 1, color: c.foreground }}>{label}</Text>
    <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}><Glyph name="chevronRight" color={c.foregroundMuted} size={18} /></View>
  </Press>;
}

/** 같은 틀에서 연 대화의 이름, 그래프, 비서로 돌아가기, 더 보기 */
export function ConversationBar({ theme, title, onGraph, onSecretary, onOpenWorkspace }: { theme: Theme; title: string; onGraph?(): void; onSecretary(): void; onOpenWorkspace?(): void }) {
  const c = theme.colors, [more, setMore] = useState(false), square = { ...pressTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.control } as const;
  return <View>
    <View testID="conversation-bar" style={{ flexDirection: "row", alignItems: "center", gap: space[8], paddingLeft: space[16], paddingRight: space[8], paddingVertical: space[4], borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface1 }}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ ...type.body, flex: 1, minWidth: 0, fontWeight: weight.strong, color: c.foreground }}>{title}</Text>
      {onGraph && <Press accessibilityRole="button" accessibilityLabel="그래프" onPress={onGraph} pressedColor={c.surface2} focusColor={c.foreground} face={square}><Icon name="Workflow" size={18} color={c.foreground} /></Press>}
      <Press accessibilityRole="button" accessibilityLabel="비서 대화" onPress={onSecretary} pressedColor={c.surface2} focusColor={c.foreground}
        face={{ ...pressTarget, justifyContent: "center", paddingHorizontal: space[12], borderRadius: radius.pill, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface0 }}><Text numberOfLines={1} style={{ ...type.label, color: c.foreground }}>비서 대화</Text></Press>
      {onOpenWorkspace && <Press accessibilityRole="button" accessibilityLabel="더 보기" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} pressedColor={c.surface2} focusColor={c.foreground} face={square}><Glyph name="dots" color={c.foreground} size={22} /></Press>}
    </View>
    {more && onOpenWorkspace && <View style={{ alignSelf: "flex-end", marginTop: space[4], marginHorizontal: space[8], marginBottom: space[8], padding: space[4], borderRadius: radius.control, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface0 }}>
      <Press accessibilityRole="button" accessibilityLabel="작업 공간에서 열기" onPress={() => { setMore(false); onOpenWorkspace(); }} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, justifyContent: "center", paddingHorizontal: space[12], borderRadius: space[8] }}><Text numberOfLines={1} style={{ ...type.label, color: c.foreground }}>작업 공간에서 열기</Text></Press>
    </View>}
  </View>;
}

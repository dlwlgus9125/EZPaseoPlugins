// 머리 왼쪽의 메뉴와 지난 비서 대화 목록. 대화에 쓰는 것만 둔다.
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import type { Agent } from "../shared/record";
import { Press } from "./kit/press";
import { pressTarget, radius, space, type, weight } from "./kit/style";
import { day, spoke, stamp } from "./model";
import { Glyph } from "./ring/glyph";

type Theme = PluginScreenProps["theme"];
function Sheet({ theme, compact, title, note, onClose, children }: { theme: Theme; compact: boolean; title: string; note?: string; onClose(): void; children: ReactNode }) {
  const c = theme.colors, edge = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const;
  return <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={{ ...edge, justifyContent: compact ? "flex-end" : "flex-start" }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${title} 닫기`} onPress={onClose} style={{ ...edge, backgroundColor: c.surface0, opacity: 0.7 }} />
    <View testID="hub-menu" style={{ margin: compact ? 0 : space[12], marginTop: compact ? 0 : 64, width: compact ? "100%" : 400, maxHeight: "80%", padding: space[16], gap: space[8], backgroundColor: c.surface0, borderWidth: 1, borderColor: c.border, borderRadius: radius.card, borderBottomLeftRadius: compact ? 0 : radius.card, borderBottomRightRadius: compact ? 0 : radius.card }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>
        <View style={{ flex: 1 }}><Text accessibilityRole="header" style={{ ...type.heading, color: c.foreground }}>{title}</Text>{note ? <Text style={{ ...type.caption, color: c.foregroundMuted }}>{note}</Text> : null}</View>
        <Press accessibilityRole="button" accessibilityLabel={`${title} 닫기`} onPress={onClose} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.control }}><Glyph name="close" color={c.foreground} size={20} /></Press>
      </View>
      {children}
    </View>
  </View>;
}

export function Menu({ theme, compact, onNew, onList, onClose }: { theme: Theme; compact: boolean; onNew(): void; onList(): void; onClose(): void }) {
  const c = theme.colors;
  return <Sheet theme={theme} compact={compact} title="메뉴" note="대화에 쓰는 것만 둡니다." onClose={onClose}>{([["새 대화", "첫 메시지", onNew], ["대화 목록", "지난 대화 · 현재 비서로 돌아가기", onList]] as const).map(([title, detail, act]) =>
    <Press key={title} accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={() => { onClose(); act(); }} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[12], paddingVertical: space[8], paddingHorizontal: space[16], borderRadius: radius.control, backgroundColor: c.surface1 }}>
      <View style={{ flex: 1, gap: 2 }}><Text style={{ ...type.label, color: c.foreground }}>{title}</Text><Text style={{ ...type.caption, color: c.foregroundMuted }}>{detail}</Text></View><Glyph name="chevronRight" color={c.foregroundMuted} size={18} /></Press>)}</Sheet>;
}

/** 지난 비서 대화. 첫 줄은 지금 비서 대화다. */
export function History({ theme, compact, rows, current, selected, now, onOpen, onClose }: { theme: Theme; compact: boolean; rows: readonly Agent[]; current: string | null; selected: string | null; now: number; onOpen(id: string): void; onClose(): void }) {
  const c = theme.colors, past = rows.filter(row => row.id !== current), hint = { ...type.caption, color: c.foregroundMuted };
  const line = (id: string, title: string, time: string | null, on: boolean) => <Press key={id} testID="secretary-row" accessibilityRole="button" accessibilityLabel={[title, time].filter(Boolean).join(" ")} accessibilityState={{ selected: on }} onPress={() => { onClose(); onOpen(id); }} pressedColor={c.surface2} focusColor={c.foreground}
    face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[12], borderRadius: radius.control, backgroundColor: on ? c.surface2 : undefined }}>
    <Icon name="MessageSquare" size={16} color={on ? c.statusSuccess : c.foregroundMuted} /><Text numberOfLines={1} style={{ ...type.caption, flex: 1, color: c.foreground, fontWeight: on ? weight.strong : weight.normal }}>{title}</Text>{time ? <Text style={hint}>{time}</Text> : null}</Press>;
  return <Sheet theme={theme} compact={compact} title="비서 대화" onClose={onClose}>
    {current && line(current, "현재 비서 대화", null, !selected)}
    {past.length ? <ScrollView style={{ flexGrow: 0 }}>{past.map((row, index) => { const group = day(spoke(row), now); return <View key={row.id}>
      {(!index || day(spoke(past[index - 1]!), now) !== group) && <Text accessibilityRole="header" style={{ ...hint, paddingHorizontal: space[12], paddingTop: space[12], paddingBottom: space[4] }}>{group}</Text>}
      {line(row.id, row.title, stamp(spoke(row), now), row.id === selected)}</View>; })}</ScrollView> : <Text style={{ ...hint, padding: space[12] }}>이전 대화가 없습니다.</Text>}
  </Sheet>;
}

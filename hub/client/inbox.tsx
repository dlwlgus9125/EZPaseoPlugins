// 결재함. 답할 것이 먼저 보이고, 답한 문서는 "보관"의 처리 이력에 있다. 저장하는 것은 없고 모두 대화의 기록에서 읽는다.
import { useState } from "react";
import { Text, View } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { docName, type World } from "../shared/record";
import { docOutcome } from "./kit/doc";
import { Press } from "./kit/press";
import { pressTarget, radius, readWidth, space, type } from "./kit/style";
import { kindName, stamp, urgent, type Row } from "./model";

type Filter = "answer" | "urgent" | "report" | "archive";
const names: Record<Filter, string> = { answer: "답할 것", urgent: "긴급", report: "보고", archive: "보관" };

export function Inbox({ theme, compact, world, waiting, now, onOpen }: { theme: PluginScreenProps["theme"]; compact: boolean; world: World; waiting: readonly Row[]; now: number; /** 문서면 그 자세히까지 연다 */ onOpen(agentId: string, doc?: string): void }) {
  const c = theme.colors, muted = { ...type.caption, color: c.foregroundMuted }, [filter, setFilter] = useState<Filter | null>(null);
  const kept: Record<Filter, readonly Row[]> = { answer: waiting, urgent: waiting.filter(row => urgent(row, now)), report: waiting.filter(row => row.kind === "report"), archive: [] };
  const rows = filter ? kept[filter] : waiting, handled = world.docs.filter(doc => doc.answer).sort((a, b) => b.answeredAt! - a.answeredAt!), place = (id: string) => world.by[id]!.role === "secretary" ? null : world.by[id]!.project;
  const line = (key: string, kind: string, title: string, meta: (string | null | undefined)[], open: () => void, hot = false) => <View key={key} style={{ borderTopWidth: 1, borderColor: c.border }}>
    <Press testID="inbox-row" accessibilityRole="button" accessibilityLabel={[kind, hot ? "긴급 · 30분 넘음" : null, title, ...meta].filter(Boolean).join(" · ")} onPress={open} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, gap: space[4], paddingVertical: space[12], paddingHorizontal: space[4], borderRadius: radius.control }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}><Text style={muted}>{kind}</Text>{hot && <><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.statusWarning }} /><Text style={{ ...type.caption, color: c.foreground }}><Text style={{ fontWeight: "600", color: c.statusWarning }}>긴급</Text> · 30분 넘음</Text></>}</View>
      <Text style={{ ...type.body, fontWeight: "600", color: c.foreground }}>{title}</Text><Text style={muted}>{meta.filter(Boolean).join(" · ")}</Text></Press></View>;
  const header = (title: string, count: number) => <View style={{ flexDirection: "row", alignItems: "center", gap: space[8], minHeight: 32 }}><Text accessibilityRole="header" style={{ ...type.label, color: c.foregroundMuted, flex: 1 }}>{title}</Text><Text style={muted}>{count}건</Text></View>;
  return <ScrollView testID="hub-inbox" style={{ flex: 1 }} contentContainerStyle={{ padding: compact ? space[16] : space[24] }}><View style={{ width: "100%", maxWidth: readWidth, alignSelf: "center", gap: space[12] }}>
    <View style={{ flexDirection: "row", flexWrap: compact ? "wrap" : "nowrap", gap: space[8] }}>{(Object.keys(names) as Filter[]).map(id => { const on = filter === id, label = kept[id].length ? `${names[id]} ${kept[id].length}` : names[id]; return <Press key={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={() => setFilter(on ? null : id)} pressedColor={c.surface2} focusColor={c.foreground} style={compact ? { flexBasis: "47%", flexGrow: 1 } : undefined}
      face={{ ...pressTarget, alignItems: "center", justifyContent: "center", paddingHorizontal: space[16], borderRadius: radius.pill, borderWidth: 1, borderColor: on ? c.accent : c.foregroundMuted, backgroundColor: on ? c.accent : undefined }}><Text numberOfLines={1} style={{ ...type.label, fontWeight: "400", color: on ? c.accentForeground : c.foreground }}>{label}</Text></Press>; })}</View>
    <Text style={muted}>보는 중: {filter === null ? "전체 · 보관 제외" : names[filter]}</Text>
    {filter === "archive" ? <View>{header("처리 이력", handled.length)}
      {handled.length ? handled.map(doc => line(doc.agentId + doc.id, [docName[doc.kind], doc.turn].filter(Boolean).join(" "), doc.input.title, [place(doc.agentId), stamp(doc.answeredAt!, now), docOutcome(doc), doc.answer?.text?.slice(0, 60)], () => onOpen(doc.agentId, doc.id))) : <Text style={{ ...muted, paddingVertical: space[8] }}>처리한 것이 없습니다.</Text>}</View>
    : rows.length ? <View>{header("답할 것 · 맨 위 고정", rows.length)}{rows.map(row => line(row.key, [kindName[row.kind], row.doc?.turn].filter(Boolean).join(" ") + (row.paseo ? " · Paseo" : ""), row.title, [place(row.agentId), stamp(row.at, now)], () => onOpen(row.agentId, row.doc?.id), urgent(row, now)))}</View>
    : filter === null || filter === "answer" ? <View>{header("답할 것 · 맨 위 고정", 0)}<Text accessibilityRole="header" style={{ ...type.heading, color: c.foreground, paddingVertical: space[12] }}>답할 것이 없어요</Text></View>
    : <Text style={muted}>이 칩에 해당하는 항목이 없습니다.</Text>}
  </View></ScrollView>;
}

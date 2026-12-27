// 오른쪽 칸의 첫 장(타일 둘)과 프로젝트.
import { Text, View } from "react-native";
import { useProjects, type PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, ProjectIcon, ScrollView } from "@getpaseo/plugin/client/ui";
import { clock, docLabel, docName } from "../shared/record";
import { buttonFace, buttonTextColor } from "./kit/button";
import { StatusDot } from "./kit/parts";
import { Press } from "./kit/press";
import { radius, readWidth, space, type } from "./kit/style";
import { lasted, type Project } from "./model";

type Theme = PluginScreenProps["theme"];
export type Panel = "tiles" | "inbox" | "projects";
export const panelName = { tiles: "현황", inbox: "결재함", projects: "프로젝트" };
const page = { padding: space[12], gap: space[8], width: "100%", maxWidth: readWidth, alignSelf: "center" } as const;

export function Tiles({ theme, waiting, onOpen }: { theme: Theme; waiting: number; onOpen(panel: Panel): void }) {
  const c = theme.colors;
  return <View testID="hub-tiles" style={{ ...page, flexDirection: "row" }}>{([["inbox", "Inbox"], ["projects", "Folder"]] as const).map(([id, icon]) => { const name = panelName[id], count = id === "inbox" ? waiting : 0;
    return <Press key={id} accessibilityRole="button" accessibilityLabel={count ? `${name}. 답할 것 ${count}건` : name} onPress={() => onOpen(id)} pressedColor={c.border} focusColor={c.foreground} style={{ flex: 1 }} face={{ height: 92, justifyContent: "center", gap: space[12], paddingHorizontal: space[16], borderRadius: radius.card, backgroundColor: c.surface2 }}>
      <View style={{ height: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Icon name={icon} size={18} color={c.foreground} />
        {count > 0 && <View style={{ minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: c.statusWarning, alignItems: "center", justifyContent: "center" }}><Text style={{ ...type.caption, fontWeight: "600", color: c.surface0 }}>{count}</Text></View>}</View>
      <Text numberOfLines={1} style={{ ...type.label, fontSize: 15, color: c.foreground }}>{name}</Text></Press>; })}</View>;
}

export function Projects({ theme, rows, now, onDoc, onChat, onGraph }: { theme: Theme; rows: readonly Project[]; now: number; onDoc(agentId: string, doc: string): void; onChat(id: string): void; /** 그래프가 없으면 비고, 단추도 없다 */ onGraph?(id: string): void }) {
  const c = theme.colors, caption = { ...type.caption, fontSize: 13, lineHeight: 20, color: c.foregroundMuted }, refs = useProjects();
  const button = (label: string, name: string, icon: string | null, onPress: () => void, primary = false) => <Press key={label} accessibilityRole="button" accessibilityLabel={`${name} ${label}`} onPress={onPress} pressedColor={primary ? c.accent : c.surface2} focusColor={c.foreground} face={{ ...buttonFace(theme, primary ? "primary" : "secondary"), flexDirection: "row", gap: space[8] }}>
    {icon && <Icon name={icon} size={16} color={buttonTextColor(theme, primary, false)} />}<Text style={{ ...type.label, color: buttonTextColor(theme, primary, false) }}>{label}</Text></Press>;
  if (!rows.length) return <View style={page}><Text style={{ ...type.body, color: c.foregroundMuted, padding: space[12] }}>진행 중이거나 답을 기다리는 프로젝트가 없습니다.</Text></View>;
  return <ScrollView testID="hub-projects" contentContainerStyle={{ ...page, gap: space[12] }}>{rows.map(({ agent, name, title, row, line, done, doing, all, talking }) => { const doc = row?.doc, ref = refs.find(one => one.id === agent.projectKey);
    return <View key={agent.id} testID="project" style={{ gap: space[12], padding: space[16], borderRadius: radius.card, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>{ref && <ProjectIcon project={ref} size={20} displayName={name} />}<Text numberOfLines={1} style={{ ...type.label, flex: 1, minWidth: 0, color: c.foreground }}>{name}</Text>
        <StatusDot color={row ? c.statusWarning : c.statusSuccess} /><Text style={{ ...caption, color: c.foreground }}>{row ? "답을 기다림" : "진행 중"}</Text></View>
      <View style={{ gap: space[4] }}><Text style={{ ...type.body, fontWeight: "600", color: c.foreground }}>{title}</Text><Text numberOfLines={2} style={caption}>{doc ? `${docLabel(doc)} · ${clock(doc.at)}` : row ? row.kind === "permission" ? `권한 대기 · ${row.title}` : row.label : line}</Text></View>
      {all > 0 && <View style={{ gap: space[4] }}><View style={{ flexDirection: "row", gap: space[4] }}>{Array.from({ length: all }, (_, index) => <View key={index} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: index < done + doing ? c.statusSuccess : c.border, opacity: index >= done && index < done + doing ? 0.45 : 1 }} />)}</View>
        <Text style={caption}>{[`일 ${all}개 중 ${done}개 끝남`, doing ? `${doing}개 진행 중` : null, talking ? lasted(now - agent.startedAt) : null].filter(Boolean).join(" · ")}</Text></View>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>{doc && button(`${docName[doc.kind]} 열기`, name, null, () => onDoc(doc.agentId, doc.id), true)}{onGraph && button("그래프", name, "Workflow", () => onGraph(agent.id))}{button("대화", name, "MessageSquare", () => onChat(row?.agentId ?? agent.id))}</View>
    </View>; })}</ScrollView>;
}

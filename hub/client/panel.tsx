// 오른쪽 칸의 타일과 프로젝트, 메뉴와 결재함에 쓰는 수.
import { Text, View } from "react-native";
import { useProjects, type PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, ProjectIcon, ScrollView } from "@getpaseo/plugin/client/ui";
import { docLabel, docName, type World } from "../shared/record";
import { buttonFace, buttonTextColor } from "./kit/button";
import { usePage } from "./kit/entry";
import { StatusDot } from "./kit/parts";
import { Press } from "./kit/press";
import { radius, readWidth, space, type } from "./kit/style";
import { useWorldValue } from "./kit/use-world";
import { lasted, stamp, waitingOf, type Project } from "./model";

type Theme = PluginScreenProps["theme"];
export type Panel = "tiles" | "inbox" | "projects" | "day" | "care-memory";
export const panelName = { tiles: "현황", inbox: "결재함", projects: "프로젝트", day: "내 하루", "care-memory": "챙기는 일·기억" };
const page = { padding: space[12], gap: space[8], width: "100%", maxWidth: readWidth, alignSelf: "center" } as const;

function Count({ theme, count, testID }: { theme: Theme; count: number; testID: string }) {
  const c = theme.colors;
  return count ? <View testID={testID} style={{ minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: c.statusWarning, alignItems: "center", justifyContent: "center" }}>
    <Text style={{ ...type.caption, fontWeight: "600", color: c.surface0 }}>{count}</Text>
  </View> : null;
}

const waitingCount = (world: World | null) => world ? waitingOf(world).length : 0;
export function SidebarCount({ theme }: { theme: Theme }) {
  return <Count theme={theme} count={useWorldValue(waitingCount)} testID="hub-menu-count" />;
}

export interface Tile { name: string; icon: string; count?: number; testID?: string; open(): void }
/** 허브의 오른쪽 칸과 일반 대화의 오른쪽 칸이 함께 쓰는 타일. */
export function TileGrid({ theme, tiles, testID }: { theme: Theme; tiles: readonly Tile[]; testID: string }) {
  const c = theme.colors;
  const tile = ({ name, icon, count = 0, testID, open }: Tile) =>
    <View key={name} style={{ flex: 1 }}><Press testID={testID} accessibilityRole="button" accessibilityLabel={count ? `${name}. 답할 것 ${count}건` : name} onPress={open} pressedColor={c.border} focusColor={c.foreground} face={{ height: 92, justifyContent: "center", gap: space[12], paddingHorizontal: space[8], borderRadius: radius.card, backgroundColor: c.surface2 }}>
      <View style={{ height: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Icon name={icon} size={18} color={c.foreground} />
        <Count theme={theme} count={count} testID="hub-inbox-count" /></View>
      <Text numberOfLines={2} style={{ ...type.label, fontSize: 15, color: c.foreground }}>{name}</Text></Press></View>;
  return <View testID={testID} style={page}>{tiles.map((left, index) => {
    if (index % 2) return null;
    const right = tiles[index + 1];
    return <View key={left.name} style={{ flexDirection: "row", gap: space[8] }}>{tile(left)}{right ? tile(right) : <View style={{ flex: 1 }} />}</View>;
  })}</View>;
}

/** 다른 플러그인의 화면. 가진 쪽이 부품을 내주면 칸 안에 그린다. */
export function OwnPage({ theme, compact, name }: { theme: Theme; compact: boolean; name: "day" | "care-memory" }) { const Page = usePage(name); return Page ? <Page theme={theme} compact={compact} /> : null; }

export function Tiles({ theme, waiting, onOpen }: { theme: Theme; waiting: number; onOpen(panel: Panel): void }) {
  const day = !!usePage("day"), care = !!usePage("care-memory");
  return <TileGrid theme={theme} testID="hub-tiles" tiles={[
    { name: panelName.inbox, icon: "Inbox", count: waiting, open: () => onOpen("inbox") },
    { name: panelName.projects, icon: "Briefcase", open: () => onOpen("projects") },
    ...(day ? [{ name: panelName.day, icon: "Sun", open: () => onOpen("day") }] : []),
    ...(care ? [{ name: panelName["care-memory"], icon: "ListChecks", open: () => onOpen("care-memory") }] : []),
  ]} />;
}

export function Projects({ theme, rows, now, onDoc, onChat, onGraph }: { theme: Theme; rows: readonly Project[]; now: number; onDoc(agentId: string, doc: string): void; onChat(id: string): void; /** 그래프가 없으면 비고, 단추도 없다 */ onGraph?(id: string): void }) {
  const c = theme.colors, caption = { ...type.caption, fontSize: 13, lineHeight: 20, color: c.foregroundMuted }, refs = useProjects();
  const button = (label: string, name: string, icon: string | null, onPress: () => void, primary = false) => <Press key={label} accessibilityRole="button" accessibilityLabel={`${name} ${label}`} onPress={onPress} pressedColor={primary ? c.accent : c.surface2} focusColor={c.foreground} face={{ ...buttonFace(theme, primary ? "primary" : "secondary"), flexDirection: "row", gap: space[8] }}>
    {icon && <Icon name={icon} size={16} color={buttonTextColor(theme, primary, false)} />}<Text style={{ ...type.label, color: buttonTextColor(theme, primary, false) }}>{label}</Text></Press>;
  if (!rows.length) return <View style={page}><Text style={{ ...type.body, color: c.foregroundMuted, padding: space[12] }}>진행 중이거나 답할 것이 있는 프로젝트가 없습니다.</Text></View>;
  return <ScrollView testID="hub-projects" contentContainerStyle={{ ...page, gap: space[12] }}>{rows.map(({ agent, name, title, row, line, done, doing, all, talking }) => { const doc = row?.doc, ref = refs.find(one => one.id === agent.projectKey);
    return <View key={agent.id} testID="project" style={{ gap: space[12], padding: space[16], borderRadius: radius.card, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>{ref && <ProjectIcon project={ref} size={20} displayName={name} />}<Text numberOfLines={1} style={{ ...type.label, flex: 1, minWidth: 0, color: c.foreground }}>{name}</Text>
        <StatusDot color={row ? c.statusWarning : c.statusSuccess} /><Text style={{ ...caption, color: c.foreground }}>{row ? "답할 것" : "진행 중"}</Text></View>
      <View style={{ gap: space[4] }}><Text style={{ ...type.body, fontWeight: "600", color: c.foreground }}>{title}</Text><Text numberOfLines={2} style={caption}>{doc ? `${docLabel(doc)} · ${stamp(Date.parse(doc.at), now)}` : row ? row.kind === "permission" ? `권한 대기 · ${row.title}` : row.label : line}</Text></View>
      {all > 0 && <View style={{ gap: space[4] }}><View style={{ flexDirection: "row", gap: space[4] }}>{Array.from({ length: all }, (_, index) => <View key={index} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: index < done + doing ? c.statusSuccess : c.border, opacity: index >= done && index < done + doing ? 0.45 : 1 }} />)}</View>
        <Text style={caption}>{[`일 ${all}개 중 ${done}개 끝남`, doing ? `${doing}개 진행 중` : null, talking ? lasted(now - agent.startedAt) : null].filter(Boolean).join(" · ")}</Text></View>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>{doc && button(`${docName[doc.kind]} 열기`, name, null, () => onDoc(doc.agentId, doc.id), true)}{onGraph && button("그래프", name, "Workflow", () => onGraph(agent.id))}{button("대화", name, "MessageSquare", () => onChat(row?.agentId ?? agent.id))}</View>
    </View>; })}</ScrollView>;
}

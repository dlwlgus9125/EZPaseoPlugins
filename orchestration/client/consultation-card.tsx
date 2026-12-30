// 총괄비서가 다른 채널에 물은 자리. 답한 문서가 접힌 줄(kit/doc.tsx)과 같은 모양이고, 누르면 그 대화가 열린다.
import { useContext } from "react";
import { Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { clock, type ConsultationCard as Card } from "../shared/record";
import { Detail } from "./kit/detail";
import { StatusDot } from "./kit/parts";
import { Press } from "./kit/press";
import { pressTarget, space, type } from "./kit/style";

export function ConsultationCard({ item: { data }, theme }: PluginTimelineItemProps<Card>) {
  const c = theme.colors, open = useContext(Detail);
  return <Press testID="consultation-card" accessibilityRole="button" accessibilityLabel={`${data.channelName} · ${data.title}`} disabled={!open} onPress={() => open?.(data.agentId, "")} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, gap: space[4], paddingVertical: space[8], borderBottomWidth: 1, borderColor: c.border }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><StatusDot color={c.foregroundMuted} /><Text style={{ ...type.caption, color: c.foregroundMuted, flexShrink: 1 }}>{data.channelName} · {clock(data.at)}</Text></View>
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}><Text style={{ ...type.label, color: c.foreground, flex: 1, minWidth: 0 }}>{data.title}</Text>{open && <Icon name="ChevronRight" size={18} color={c.foregroundMuted} />}</View></Press>;
}

// 단계 띠의 테두리와 머리. 접힌 띠의 누름은 노드가 받는다.
import { Text, View } from "react-native";
import { lasted, type PlacedStage } from "../shared/shape";
import { stageHead } from "./stage-layout";
import type { Theme } from "./kit/parts";
import { radius, space, type } from "./kit/style";
import { words } from "./node";

export function StageBand({ band, theme, dim }: { band: PlacedStage; theme: Theme; dim: boolean }) {
  const c = theme.colors, { x, y, width, height, status, word, title, spent, folded } = band;
  const border = status === "running" ? c.accent : status === "failed" ? c.statusDanger : c.border;
  const muted = status === "waiting" || dim && status === "complete", ink = muted ? c.foregroundMuted : c.foreground;
  const extra = band.more ? ` 외 ${band.more}` : "";
  const caption = { ...type.caption, color: c.foregroundMuted };
  return <View pointerEvents="none" accessibilityElementsHidden={folded} importantForAccessibility={folded ? "no-hide-descendants" : "auto"} testID={`graph-${band.id}`} style={{ position: "absolute", left: x, top: y, width, height, borderRadius: radius.control, backgroundColor: muted ? c.surface0 : c.surface1 }}>
    <View style={{ position: "absolute", top: 0, left: 0, width, height, borderRadius: radius.control, borderWidth: 1, borderStyle: status === "waiting" ? "dashed" : "solid", borderColor: status === "waiting" ? c.foregroundMuted : border, opacity: status === "waiting" ? 0.52 : 1 }} />
    <View testID="graph-stage-head" style={{ height: stageHead, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[12], borderBottomWidth: folded ? 0 : 1, borderColor: border }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[4] }}>
        <Text accessibilityRole="header" numberOfLines={1} style={{ ...type.label, color: ink, flexShrink: 1 }}>{extra ? title.slice(0, -extra.length) : title}</Text>
        {!!extra && <Text numberOfLines={1} style={{ ...type.label, color: ink, flexShrink: 0 }}>{extra.trim()}</Text>}
      </View>
      <View style={{ flexDirection: extra ? "column" : "row", alignItems: extra ? "flex-end" : "center", gap: extra ? 0 : space[8] }}>
        <Text numberOfLines={1} style={{ ...caption, color: status === "complete" && !muted ? c.statusSuccess : ink }}>{word ?? words[status]}</Text>
        {spent !== undefined && <Text numberOfLines={1} style={caption}>{lasted(spent)}</Text>}
      </View>
    </View>
  </View>;
}

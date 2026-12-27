// 복사본. 원본은 plugins/kit/parts.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 카드와 목록. 지금 허브의 work-plan-parts와 project-marks에서 여러 플러그인이 함께 쓰는 것만 옮겼다.
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { isDarkSurface, radius, space, type } from "./style";

export type Theme = PluginScreenProps["theme"];
export function StatusDot({ color }: { color: string }) {
  return <View style={{ width: 8, height: 8, borderRadius: radius.pill, backgroundColor: color }} />;
}
export function PlanCard({ theme, children, testID }: { theme: Theme; children: ReactNode; testID?: string }) {
  const c = theme.colors;
  return <View testID={testID} style={{ padding: space[16], gap: space[12], borderRadius: radius.card, borderWidth: 1, borderColor: c.border,
    backgroundColor: isDarkSurface(c.surface0) ? c.surface2 : c.surface1 }}>{children}</View>;
}
/** A section inside a card: name, optional count, then content. Later sections get a top rule. */
export function PlanSection({ theme, name, extra, first = false, children }: { theme: Theme; name: string; extra?: string; first?: boolean; children: ReactNode }) {
  const c = theme.colors;
  return <View style={{ gap: space[8], ...(first ? {} : { paddingTop: space[12], borderTopWidth: 1, borderColor: c.border }) }}>
    <View accessibilityRole="header" style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
      <Text style={{ ...type.label, color: c.foregroundMuted }}>{name}</Text>
      {extra ? <Text style={{ ...type.caption, color: c.foregroundMuted }}>{extra}</Text> : null}
    </View>
    {children}
  </View>;
}
export function PlanList({ theme, items }: { theme: Theme; items: readonly string[] }) {
  const c = theme.colors;
  if (!items.length) return <Text style={{ ...type.body, color: c.foregroundMuted }}>없음</Text>;
  return <View style={{ gap: space[8] }}>{items.map((item, index) => <View key={index} style={{ flexDirection: "row", alignItems: "flex-start", gap: space[8] }}>
    <View style={{ width: 20, paddingTop: 3, alignItems: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: 20, height: 20, borderRadius: radius.pill, borderWidth: 1, borderColor: c.foregroundMuted, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ ...type.caption, color: c.foreground }}>{index + 1}</Text></View></View>
    <Text style={{ ...type.body, color: c.foreground, flex: 1, minWidth: 0 }}>{item}</Text>
  </View>)}</View>;
}

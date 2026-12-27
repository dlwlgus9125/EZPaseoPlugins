// 복사본. 원본은 plugins/kit/selection.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { isDarkSurface, radius, space } from "./style";

type Theme = PluginScreenProps["theme"];

export function SelectionTint({ theme }: { theme: Theme }) {
  return <View pointerEvents="none" style={{
    position: "absolute", inset: 0, borderRadius: radius.control, backgroundColor: theme.colors.accent, opacity: 0.08,
  }} />;
}

export function ChoiceMark({ theme, checked, checkbox = false }: { theme: Theme; checked: boolean; checkbox?: boolean }) {
  const c = theme.colors;
  const checkColor = checkbox || !isDarkSurface(c.surface0) ? c.accent : c.foreground;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{
    width: 20, height: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.surface0,
    borderWidth: 1, borderColor: checkbox && checked ? c.accent : c.foregroundMuted, borderRadius: checkbox ? space[4] : radius.pill,
  }}>
    {checked && <Icon name="Check" size={14} color={checkColor} />}
  </View>;
}

export function TabIndicator({ theme }: { theme: Theme }) {
  const c = theme.colors;
  return <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center" }}>
    <View style={{ padding: 1, borderRadius: radius.pill, backgroundColor: c.surface0 }}>
      <View style={{ width: space[24], height: 2, borderRadius: radius.pill, backgroundColor: c.accent }} />
    </View>
  </View>;
}

// 복사본. 원본은 plugins/kit/segment.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { pressTarget, radius, space, type } from "./style";
import { Press } from "./press";
import { TabIndicator } from "./selection";

export function Segment<T extends string>({ theme, options, value, onSelect, motion = false, frame, stretch = false }: {
  theme: PluginScreenProps["theme"];
  compact: boolean;
  options: readonly { value: T; label: string; accessibilityLabel?: string }[];
  value: T;
  onSelect(value: T): void;
  motion?: boolean;
  /** Track color when the segment sits on a surface1 bar (default surface1). */
  frame?: string;
  /** Fill the parent width with equal-width options. */
  stretch?: boolean;
}) {
  const c = theme.colors;
  const track = frame ?? c.surface1;
  return <View accessibilityRole="tablist" style={{
    alignSelf: stretch ? "stretch" : "flex-start", flexDirection: "row", flexWrap: stretch ? "nowrap" : "wrap", backgroundColor: track, borderRadius: radius.pill, padding: 2,
  }}>
    {options.map(option => {
      const selected = option.value === value;
      const props = {
        accessibilityRole: "tab" as const, accessibilityLabel: option.accessibilityLabel ?? option.label,
        accessibilityState: { selected }, onPress: () => onSelect(option.value),
      };
      const face = {
        ...pressTarget, justifyContent: "center" as const, alignItems: "center" as const, borderRadius: radius.pill,
        paddingVertical: space[4], paddingHorizontal: space[12], backgroundColor: selected ? c.surface2 : track,
      };
      const label = <><Text style={{ ...type.label, color: selected ? c.foreground : c.foregroundMuted }}>
        {option.label}
      </Text>{selected && <TabIndicator theme={theme} />}</>;
      return <Press key={option.value} {...props} animateScale={motion} face={face}
        style={stretch ? { flex: 1 } : { flexShrink: 1 }} pressedColor={c.surface2} focusColor={c.foreground}>{label}</Press>;
    })}
  </View>;
}

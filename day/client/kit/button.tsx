// 복사본. 원본은 plugins/kit/button.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { Text } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { isDarkSurface, pressTarget, radius, space, type } from "./style";
import { Press } from "./press";

export function buttonFace(theme: PluginScreenProps["theme"], variant: "primary" | "secondary" | "text", disabled = false) {
  const c = theme.colors;
  const primary = variant === "primary" && !disabled;
  // S1(명세 12절): 비활성 주 단추는 채운 색 없이 테두리와 흐린 글자만 둔다. 활성처럼 보이지 않게 한다.
  const inertPrimary = variant === "primary" && disabled;
  const secondary = variant === "secondary" || inertPrimary;
  const framed = secondary || (primary && isDarkSurface(c.surface0));
  return {
    ...pressTarget, justifyContent: "center" as const, alignItems: "center" as const,
    paddingVertical: space[4], paddingHorizontal: space[12], borderRadius: radius.control,
    backgroundColor: primary ? c.accent : inertPrimary ? undefined : secondary ? c.surface2 : undefined,
    borderWidth: framed ? 1 : 0, borderColor: framed ? c.foregroundMuted : undefined,
  };
}

export function buttonTextColor(theme: PluginScreenProps["theme"], primary: boolean, disabled: boolean) {
  const c = theme.colors;
  return primary ? disabled ? c.foregroundMuted : c.accentForeground : c.foreground;
}

export function Button({
  theme, label, accessibilityLabel = label, onPress,
  variant = "secondary", disabled = false, expanded, motion = false, fill = false,
}: {
  theme: PluginScreenProps["theme"];
  compact: boolean;
  label: string;
  accessibilityLabel?: string;
  onPress(): void;
  variant?: "primary" | "secondary" | "text";
  disabled?: boolean;
  expanded?: boolean;
  motion?: boolean;
  fill?: boolean;
}) {
  const c = theme.colors;
  const primary = variant === "primary";
  const face = buttonFace(theme, variant, disabled);
  const state = expanded === undefined ? { disabled } : { disabled, expanded };
  const text = <Text style={{ ...type.label, color: buttonTextColor(theme, primary, disabled) }}>
    {variant === "text" ? label + " ›" : label}
  </Text>;
  return <Press accessibilityRole="button" accessibilityLabel={accessibilityLabel} animateScale={motion}
    accessibilityState={state} disabled={disabled} onPress={onPress}
    style={{ ...(fill ? { flex: 1, alignSelf: "stretch" } : { alignSelf: "flex-start", flexShrink: 1 }), opacity: disabled && !primary ? 0.45 : 1 }}
    face={face} pressedColor={primary && !disabled ? c.accent : c.surface2} focusColor={c.foreground}>{text}</Press>;
}

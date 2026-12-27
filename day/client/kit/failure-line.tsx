// 복사본. 원본은 plugins/kit/failure-line.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Button } from "./button";
import { space, type } from "./style";

export function FailureLine({ theme, compact, text, action, actions, tone = "danger" }: {
  theme: PluginScreenProps["theme"];
  compact: boolean;
  text: string;
  action?: { label: string; onPress(): void };
  actions?: ReactNode;
  tone?: "danger" | "warning";
}) {
  const c = theme.colors;
  return <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[8] }}>
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: space[8] }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone === "danger" ? c.statusDanger : c.statusWarning }} />
      <Text accessibilityRole={tone === "danger" ? "alert" : undefined} accessibilityLiveRegion="polite"
        style={{ ...type.caption, color: c.foreground, flexShrink: 1 }}>{text}</Text>
    </View>
    {action && <Button theme={theme} compact={compact} variant="text" {...action} />}
    {actions}
  </View>;
}

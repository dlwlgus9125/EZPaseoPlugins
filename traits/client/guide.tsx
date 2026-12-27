// 대화에 남는 "받은 지침" 카드. 누르면 붙은 글 전문이 보인다.
import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { GuideCard } from "../shared/card";

export function Guides({ item, theme }: PluginTimelineItemProps<GuideCard>) {
  return <View>{item.data.parts.map(part => <Guide key={part.name} theme={theme} {...part} />)}</View>;
}
function Guide({ theme, name, rev, text }: { theme: PluginTimelineItemProps<GuideCard>["theme"]; name: string; rev: number; text: string }) {
  const c = theme.colors, [open, setOpen] = useState(false), label = `받은 지침: ${name} · ${rev}판 · ${text.length.toLocaleString("ko-KR")}자`;
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text style={{ fontSize: 13, color: c.foregroundMuted }}>{label}</Text><Icon name={open ? "ChevronDown" : "ChevronRight"} size={13} color={c.foregroundMuted} />
    </Pressable>
    {open && <View style={{ padding: 16, borderRadius: 12, backgroundColor: c.surface1 }}><Markdown>{text}</Markdown></View>}
  </View>;
}

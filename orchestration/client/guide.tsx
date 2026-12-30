// 받은 지침 카드. 이 대화에 붙은 역할 글을 한 줄로 보이고, 누르면 전문이 나온다.
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import type { guideCardSchema } from "../shared/card";
import { radius, space } from "./kit/style";

export function GuideCard({ item: { data }, theme }: PluginTimelineItemProps<z.output<typeof guideCardSchema>>) {
  const c = theme.colors, [open, setOpen] = useState(false), label = `받은 지침: ${data.name} · ${data.rev}판 · ${data.chars.toLocaleString("ko-KR")}자`;
  return <View testID="guide-card">
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 32, flexDirection: "row", alignItems: "center", gap: space[8] }}>
      <Text style={{ flexShrink: 1, fontSize: 13, color: c.foregroundMuted }}>{label}</Text><Icon name={open ? "ChevronDown" : "ChevronRight"} size={13} color={c.foregroundMuted} /></Pressable>
    {open && <View style={{ padding: space[16], borderRadius: radius.control, backgroundColor: c.surface1 }}><Markdown>{data.text}</Markdown></View>}
  </View>;
}

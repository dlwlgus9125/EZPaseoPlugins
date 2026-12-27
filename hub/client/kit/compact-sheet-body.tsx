// 복사본. 원본은 plugins/kit/compact-sheet-body.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { ReactNode } from "react";
import { View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { space } from "./style";

/** 좁은 화면 시트의 몸통: 본문만 스크롤하고 아래 줄(단추·막힘 안내)은 스크롤 밖에 고정한다. SheetFrame과 FormSheet가 함께 쓴다. */
export function CompactSheetBody({ theme, children, footer }: { theme: PluginScreenProps["theme"]; children: ReactNode; footer: ReactNode }) {
  const c = theme.colors;
  return <View style={{ flexShrink: 1, minHeight: 0, gap: space[12] }}>
    <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: space[12] }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    {footer ? <View style={{ flexShrink: 0, paddingTop: space[12], borderTopWidth: 1, borderColor: c.border }}>{footer}</View> : null}
  </View>;
}

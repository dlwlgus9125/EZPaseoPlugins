// 복사본. 원본은 plugins/kit/sheet-frame.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { useContext, useEffect, useRef, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView } from "@getpaseo/plugin/client/ui";
import { FormSheetRegistration } from "./form-sheet";
import { CompactSheetBody } from "./compact-sheet-body";
import { Press } from "./press";
import { pressTarget, radius, space, type } from "./style";

/**
 * 검토 시트의 틀. 좁은 화면은 호스트 Modal(아래에서 올라옴), 넓은 화면은 허브 오른쪽 패널 안에 그린다(시안 README 4절 C6).
 * 몸통은 스크롤하고 보내는 단추 줄(footer)은 아래에 고정한다.
 * 좁은 화면은 Modal.Content를 scrollable=false로 받아(호스트가 높이를 제한한 본문) 본문만 자기 ScrollView로 스크롤한다.
 * 본문 ScrollView는 내용 높이에서 시작해 줄어들기만 한다(flexGrow 0, flexShrink 1). 높이가 최대 높이로만 제한되어도 0으로 접히지 않는다.
 */
export function SheetFrame({ theme, compact, title, meta, onClose, children, footer }: {
  theme: PluginScreenProps["theme"]; compact: boolean; title: string; meta: string;
  onClose(): void; children: ReactNode; footer?: ReactNode;
}) {
  const c = theme.colors;
  const heading = useRef<View>(null);
  const register = useContext(FormSheetRegistration);
  useEffect(() => compact ? register?.() : undefined, [register, compact]);
  useEffect(() => { heading.current?.focus(); }, [title]);
  const head = <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space[8], paddingHorizontal: space[16], paddingTop: space[12],
    paddingBottom: space[12], borderBottomWidth: 1, borderColor: c.border }}>
    {/* 열 때 제목에 초점을 준다(화면 읽기·키보드 시작점). 제목은 조작하는 칸이 아니므로 초점 테두리는 그리지 않는다. */}
    <View ref={heading} focusable accessible accessibilityRole="header" accessibilityLabel={`${title}. ${meta}`}
      style={{ flex: 1, minWidth: 0, gap: space[4], outlineStyle: "solid", outlineWidth: 0 }}>
      <Text style={{ ...type.heading, color: c.foreground }}>{title}</Text>
      {meta ? <Text style={{ ...type.caption, color: c.foregroundMuted }}>{meta}</Text> : null}
    </View>
    <Press accessibilityRole="button" accessibilityLabel="시트 닫기" onPress={onClose} pressedColor={c.surface2} focusColor={c.foreground}
      face={{ ...pressTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.control }}>
      <Icon name="X" color={c.foreground} size={20} />
    </Press>
  </View>;
  const body = <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space[16], gap: space[12] }}>{children}</ScrollView>;
  const foot = footer ? <View style={{ gap: space[8], paddingHorizontal: space[16], paddingVertical: space[12], borderTopWidth: 1, borderColor: c.border }}>{footer}</View> : null;
  if (compact) return <Modal title={title} open onOpenChange={open => { if (!open) onClose(); }}>
    <Modal.Content scrollable={false}>
      <CompactSheetBody theme={theme} footer={footer ? <View style={{ gap: space[8] }}>{footer}</View> : null}>
        {meta ? <Text style={{ ...type.caption, color: c.foregroundMuted }}>{meta}</Text> : null}
        {children}
      </CompactSheetBody>
    </Modal.Content>
  </Modal>;
  return <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={{ flex: 1, backgroundColor: c.surface0 }}>
    {head}{body}{foot}
  </View>;
}

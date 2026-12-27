// 복사본. 원본은 plugins/kit/form-sheet.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { createContext, useContext, useEffect, type ReactNode } from "react";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Modal } from "@getpaseo/plugin/client/ui";
import { View } from "react-native";
import { FailureLine } from "./failure-line";
import { CompactSheetBody } from "./compact-sheet-body";
import { space } from "./style";

export const FormSheetRegistration = createContext<(() => () => void) | null>(null);

export function FormSheet({ theme, compact, title, onClose, children, actions, error }: {
  theme: PluginScreenProps["theme"];
  compact: boolean;
  title: string;
  onClose(): void;
  children: ReactNode;
  actions: ReactNode;
  error?: string | null;
}) {
  const register = useContext(FormSheetRegistration);
  useEffect(() => register?.(), [register]);
  // 본문만 스크롤하고 실패 줄과 단추 줄은 아래에 고정한다(SheetFrame과 같은 좁은 몸통).
  return <Modal title={title} open onOpenChange={open => { if (!open) onClose(); }}>
    <Modal.Content scrollable={false}>
      <CompactSheetBody theme={theme} footer={<View style={{ gap: space[8] }}>
        {error && <FailureLine theme={theme} compact={compact} text={error} />}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8], alignItems: "center" }}>{actions}</View>
      </View>}>
        {children}
      </CompactSheetBody>
    </Modal.Content>
  </Modal>;
}

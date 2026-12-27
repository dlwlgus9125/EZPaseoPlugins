// 끝낸 만큼 차는 작은 고리.
import { View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { Theme } from "./kit/parts";

export function Ring({ theme, done, total }: { theme: Theme; done: number; total: number }) {
  const c = theme.colors, around = 2 * Math.PI * 9, open = "<";
  const svg = `${open}svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="3">${open}circle cx="12" cy="12" r="9" stroke="${c.border}"/>${done ? `${open}circle cx="12" cy="12" r="9" stroke="${c.statusSuccess}" stroke-dasharray="${done / total * around} ${around}" transform="rotate(-90 12 12)"/>` : ""}${open}/svg>`;
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={`할 일 ${total}개 중 ${done}개 끝`}><Icon icon={{ svg }} size={48} /></View>;
}

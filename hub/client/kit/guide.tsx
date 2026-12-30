// 복사본. 원본은 plugins/kit/guide.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 채널 지침의 모양. 카드, 지침 화면, 지난 판이 함께 쓴다.
import { Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { Theme } from "./parts";
import { space, type } from "./style";

export const chars = (count: number) => `${count.toLocaleString("ko-KR")}자`;
/** 화면에는 글머리표와 소제목 표시를 빼고 보인다. */
export const bare = (line: string) => line.replace(/^(- |## )/, "");

export const GuideHead = ({ theme, text }: { theme: Theme; text: string }) => <Text accessibilityRole="header" style={{ ...type.label, color: theme.colors.foregroundMuted, paddingTop: space[8] }}>{text}</Text>;
export function GuideLine({ theme, line }: { theme: Theme; line: string }) {
  const body = { ...type.body, color: theme.colors.foreground };
  return <View style={{ flexDirection: "row", gap: space[8] }}>{line.startsWith("- ") && <Text style={{ ...body, color: theme.colors.foregroundMuted }}>·</Text>}<Text style={{ ...body, flex: 1, minWidth: 0 }}>{bare(line)}</Text></View>;
}
export const GuideText = ({ theme, text }: { theme: Theme; text: string }) => <View style={{ gap: space[8] }}>{text.trim().split("\n").filter(line => line.trim()).map((line, index) => line.startsWith("## ") ? <GuideHead key={index} theme={theme} text={bare(line)} /> : <GuideLine key={index} theme={theme} line={line} />)}</View>;

/** 없어지는 줄과 생기는 줄 */
export function GuideChange({ theme, gone, came, small }: { theme: Theme; gone: readonly string[]; came: readonly string[]; small?: boolean }) {
  const c = theme.colors, size = small ? type.caption : type.body;
  const row = (line: string, index: number, added: boolean) => <View key={`${added}${index}`} accessible accessibilityLabel={`${added ? "+" : "−"} ${bare(line)}`} style={{ flexDirection: "row", gap: space[8] }}><View style={{ height: size.lineHeight, justifyContent: "center" }}><Icon name={added ? "Plus" : "Minus"} size={small ? 12 : 16} color={added ? c.statusSuccess : c.foregroundMuted} /></View>
    <Text style={{ ...size, flex: 1, minWidth: 0, color: added ? c.foreground : c.foregroundMuted, textDecorationLine: added ? "none" : "line-through" }}>{bare(line)}</Text></View>;
  return <View style={{ gap: small ? space[4] : space[8] }}>{gone.map((line, index) => row(line, index, false))}{came.map((line, index) => row(line, index, true))}</View>;
}

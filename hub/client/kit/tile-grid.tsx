// 복사본. 원본은 plugins/kit/tile-grid.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Press } from "./press";
import { radius, readWidth, space, type } from "./style";

type Theme = PluginScreenProps["theme"];
const page = { padding: space[12], gap: space[8], width: "100%", maxWidth: readWidth, alignSelf: "center" } as const;

export function Count({ theme, count, testID }: { theme: Theme; count: number; testID: string }) {
  const c = theme.colors;
  return count ? <View testID={testID} style={{ minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: c.statusWarning, alignItems: "center", justifyContent: "center" }}>
    <Text style={{ ...type.caption, fontWeight: "600", color: c.surface0 }}>{count}</Text>
  </View> : null;
}

export interface Tile { name: string; icon: string; count?: number; testID?: string; open(): void }
/** 허브의 오른쪽 칸과 일반 대화의 오른쪽 칸이 함께 쓰는 타일. */
export function TileGrid({ theme, tiles, testID }: { theme: Theme; tiles: readonly Tile[]; testID: string }) {
  const c = theme.colors;
  const tile = ({ name, icon, count = 0, testID, open }: Tile) =>
    <View key={name} style={{ flex: 1 }}><Press testID={testID} accessibilityRole="button" accessibilityLabel={count ? `${name}. 답할 것 ${count}건` : name} onPress={open} pressedColor={c.border} focusColor={c.foreground} face={{ height: 92, justifyContent: "center", gap: space[12], paddingHorizontal: space[8], borderRadius: radius.card, backgroundColor: c.surface2 }}>
      <View style={{ height: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Icon name={icon} size={18} color={c.foreground} />
        <Count theme={theme} count={count} testID="hub-inbox-count" /></View>
      <Text numberOfLines={2} style={{ ...type.label, fontSize: 15, color: c.foreground }}>{name}</Text></Press></View>;
  return <View testID={testID} style={page}>{tiles.map((left, index) => {
    if (index % 2) return null;
    const right = tiles[index + 1];
    return <View key={left.name} style={{ flexDirection: "row", gap: space[8] }}>{tile(left)}{right ? tile(right) : <View style={{ flex: 1 }} />}</View>;
  })}</View>;
}

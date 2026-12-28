// 카드의 가면에 마우스를 올렸을 때 뜨는 풍선. 카드에 붙은 지침의 이름과 한 줄 설명을 보인다. 그림판을 벗어나지 않는다.
import { useState } from "react";
import { Text, View } from "react-native";
import { textWidth } from "../shared/lines";
import type { Point, Size } from "../shared/shape";
import type { Theme } from "./kit/parts";
import { radius, type } from "./kit/style";
import type { Hint } from "./node";
import { clamp } from "./viewport";

const name = 88, pad = 12;
export function Tip({ hint, theme, origin, field }: { hint: Hint; theme: Theme; /** 그림판의 왼쪽 위 */ origin: Point; field: Size }) {
  const c = theme.colors, rows = hint.node.traits ?? [], [height, setHeight] = useState(rows.length * 20 + 18), room = field.width - 16;
  const width = Math.min(room, name + pad * 2 + 10 + Math.max(...rows.map(one => textWidth(one.about ?? "", 13)))), x = clamp(hint.x - origin.x - 8, 8, Math.max(8, field.width - width - 8)), below = hint.y - origin.y + hint.height + 6, y = below + height + 8 > field.height ? hint.y - origin.y - height - 6 : below;
  return <View pointerEvents="none" testID="graph-traits-tip" onLayout={({ nativeEvent: { layout } }) => setHeight(layout.height)} style={{ position: "absolute", left: x, top: Math.max(8, y), width, paddingHorizontal: pad, paddingVertical: 8, borderRadius: radius.control, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2, boxShadow: "0px 8px 24px rgba(0, 0, 0, 0.35)" }}>
    {rows.map(one => <View key={one.name} style={{ flexDirection: "row", gap: 8 }}><Text style={{ ...type.caption, lineHeight: 20, fontWeight: type.label.fontWeight, color: c.foreground, width: name }}>{one.name}</Text><Text style={{ ...type.caption, lineHeight: 20, color: c.foregroundMuted, flex: 1 }}>{one.about}</Text></View>)}
  </View>;
}

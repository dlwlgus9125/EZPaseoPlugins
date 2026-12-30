// 채널을 고르는 두 모습. 왼쪽 칸이 있으면 링 아래의 줄, 없으면 머리줄의 이름이다. 줄에는 이름, 고른 표시, 새 답만 둔다.
import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { Channel } from "../shared/record";
import { StatusDot } from "./kit/parts";
import { Press } from "./kit/press";
import { pressTarget, radius, space, type, weight } from "./kit/style";
import { fitTabs, unseen } from "./model";

type Theme = PluginScreenProps["theme"];
export interface ChannelView { channels: readonly Channel[]; /** 보고 있는 채널 */ current: string; /** 그 채널의 대화를 보는 중. 업무 대화를 보면 바탕은 그 업무의 카드로 옮겨 가고 이름만 굵다 */ here: boolean; /** 새 답이 있는 채널 */ unread: ReadonlySet<string>; onPick(id: string): void }
const said = (name: string, unread: boolean) => unread ? `${name}, 새 답` : name;

/** 채널의 줄들. 왼쪽 칸과 "더보기"가 함께 쓴다. */
export function ChannelList({ theme, channels, current, here, unread, onPick, testID }: ChannelView & { theme: Theme; testID: string }) {
  const c = theme.colors;
  return <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>{channels.map(({ id, name }) => { const on = id === current;
    return <Press key={id} testID={testID} accessibilityRole="button" accessibilityLabel={said(name, unread.has(id))} accessibilityState={{ selected: on }} onPress={() => onPick(id)} pressedColor={c.surface2} focusColor={c.foreground}
      face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[12], borderRadius: radius.control, backgroundColor: on && here ? c.surface2 : undefined }}>
      <Text numberOfLines={1} style={{ ...type.body, flex: 1, minWidth: 0, color: c.foreground, fontWeight: on ? weight.strong : weight.normal }}>{name}</Text>{unread.has(id) && <StatusDot color={c.statusSuccess} />}</Press>; })}</ScrollView>;
}

/** 많아지면 이 안에서 밀어, 아래의 "답할 것"과 "진행 중"이 늘 남는다. */
export function ChannelRows({ problem, ...view }: ChannelView & { theme: Theme; /** 목록을 받지 못한 까닭 */ problem: ReactNode }) {
  const c = view.theme.colors;
  return <View testID="channels" style={{ alignSelf: "stretch", maxHeight: "45%", gap: space[4], paddingBottom: space[12] }}>
    <Text accessibilityRole="header" style={{ ...type.caption, fontWeight: weight.strong, color: c.foregroundMuted }}>채널</Text>
    <ChannelList {...view} testID="channel-row" />{problem}
  </View>;
}

const PAD = space[8], LOOSE = space[12], MORE = "·";
/** 머리줄의 이름. 다 들어가지 않으면 끝이 "더보기"가 된다. 고른 것은 늘 보인다. 옆으로 밀면 앱이 메뉴를 여므로 밀지 않는다. */
export function ChannelTabs({ theme, channels, current, here, unread, alone, onPick, onMore }: ChannelView & { theme: Theme; /** 옆에 제목이 없다. 있으면 이름만큼만 차지하고 제목이 바로 뒤에 온다 */ alone: boolean; onMore(): void }) {
  const c = theme.colors, [room, setRoom] = useState(0), [sizes, setSizes] = useState<Record<string, number>>({}), key = (one: Channel) => one.id + one.name;
  const known = !!sizes[MORE] && channels.every(one => sizes[key(one)]), widths = channels.map(one => sizes[key(one)] ?? 0), total = widths.reduce((sum, one) => sum + one, 0), loose = total + channels.length * 2 * (LOOSE - PAD);
  const shown = known && room ? fitTabs(channels, widths, sizes[MORE]!, room, current) : channels;
  const more = unseen(channels, shown, unread), dot = <View style={{ position: "absolute", top: 8, right: 2 }}><StatusDot color={c.statusSuccess} /></View>;
  const tight = { minHeight: 48, minWidth: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: PAD, borderRadius: radius.control } as const, face = { ...tight, paddingHorizontal: known && loose <= room ? LOOSE : PAD } as const;
  const label = (text: string, strong: boolean) => <Text numberOfLines={1} style={{ ...type.label, flexShrink: 1, color: strong ? c.foreground : c.foregroundMuted, fontWeight: strong ? weight.strong : weight.normal }}>{text}</Text>;
  /** 가장 굵을 때의 너비를 보이지 않는 줄에서 잰다. */
  const measure = (id: string, text: string) => <View key={id} onLayout={({ nativeEvent: { layout } }) => setSizes(now => Math.abs((now[id] ?? 0) - layout.width) < 0.5 ? now : { ...now, [id]: layout.width })} style={tight}><Text numberOfLines={1} style={type.label}>{text}</Text></View>;
  return <View testID="channel-tabs" onLayout={({ nativeEvent: { layout } }) => setRoom(layout.width)} style={{ flexGrow: alone ? 1 : 0, flexShrink: 1, flexBasis: alone ? 0 : known ? loose : 240, minWidth: 0, minHeight: 48 }}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: 4000, flexDirection: "row", opacity: 0 }}>{channels.map(one => measure(key(one), one.name))}{measure(MORE, "더보기")}</View>
    <View style={{ flexDirection: "row", opacity: known && room ? 1 : 0 }}>
      {shown.map(({ id, name }) => { const on = id === current;
        return <Press key={id} testID="channel-tab" accessibilityRole="button" accessibilityLabel={said(name, unread.has(id))} accessibilityState={{ selected: on }} onPress={() => onPick(id)} pressedColor={c.surface2} focusColor={c.foreground} style={{ flexShrink: 1 }} face={{ ...face, flexShrink: 1, backgroundColor: on && here ? c.surface2 : undefined }}>
          {label(name, on)}{unread.has(id) && dot}</Press>; })}
      {shown.length < channels.length && <Press testID="channel-more" accessibilityRole="button" accessibilityLabel={said("더보기", more)} onPress={onMore} pressedColor={c.surface2} focusColor={c.foreground} face={face}>{label("더보기", false)}{more && dot}</Press>}
    </View>
  </View>;
}

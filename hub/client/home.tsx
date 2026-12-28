// 첫 화면. 넓으면 링과 목록이 왼쪽, 대화가 오른쪽이고, 좁아지면 위아래로 쌓고, 휴대폰은 목록을 한 줄로 접는다.
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { dismissKeyboard } from "./kit/keyboard";
import { space } from "./kit/style";
import type { RingKind, Row, Running } from "./model";
import { Ring } from "./ring/ring";
import { List, WaitingBar } from "./waiting";

/** 왼쪽 칸의 너비, 나란히 둘 수 있는 가장 좁은 너비, 링과 목록을 위에 둘 수 있는 가장 낮은 높이. 지금 허브의 값이다. */
const SIDE = 340, SIDE_MIN = 680, TOP_MIN_HEIGHT = 440;

export function Home({ theme, compact, ring, ringLabel, onRing, waiting, folded, running, selectedId, peer, onOpen, onInbox, onTop, children }: {
  theme: PluginScreenProps["theme"]; compact: boolean; ring: RingKind; ringLabel: string; onRing(): void; waiting: readonly Row[]; /** 결재함이 옆에 열려 있어 같은 목록을 접는다 */ folded: boolean; running: readonly Running[]; selectedId: string | null;
  /** 비서가 아닌 대화를 보는 중. 좁은 화면에서는 목록을 접는다 */ peer: boolean; onOpen(agentId: string): void; /** 휴대폰의 띠가 바로 여는 결재함 */ onInbox(): void; /** 큰 링이 보이는가. 접히면 머리에 작은 링이 온다 */ onTop(shown: boolean): void; children: ReactNode;
}) {
  const c = theme.colors, [area, setArea] = useState({ width: 0, height: 0 }), [open, setOpen] = useState(false);
  const side = !compact && (!area.width || area.width >= SIDE_MIN), top = side || !compact && !peer && (!area.height || area.height >= TOP_MIN_HEIGHT), bar = compact && !peer && waiting.length + running.length > 0, direct = waiting.length > 0;
  useEffect(() => { onTop(top); }, [top]);
  useEffect(() => { if (!bar) setOpen(false); }, [bar]);
  const lists = (pick: (agentId: string) => void) => <View style={{ alignSelf: "stretch", flexShrink: 1, minHeight: 0, gap: space[16] }}>
    <List theme={theme} name="waiting" title="답할 것" rows={folded ? [] : waiting} selectedId={selectedId} onOpen={pick} />
    <List theme={theme} name="running" title="진행 중" rows={running} selectedId={selectedId} onOpen={pick} /></View>;
  const head = <><View style={{ alignItems: "center", paddingBottom: space[16] + space[4] }}><Ring theme={theme} kind={ring} waiting={waiting.length} size={side ? 220 : 168} hint={ring === "attention" ? "눌러서 열기" : undefined} accessibilityLabel={ringLabel} onPress={onRing} /></View>{lists(onOpen)}</>;
  return <View testID="hub-home" onLayout={({ nativeEvent: { layout: { width, height } } }) => setArea(now => now.width === width && now.height === height ? now : { width, height })} style={{ flex: 1, minHeight: 0, flexDirection: side ? "row" : "column" }}>
    {side ? <View style={{ width: SIDE, alignItems: "center", gap: space[4], paddingVertical: space[16] + space[4], paddingHorizontal: space[16], borderRightWidth: 1, borderColor: c.border }}>{head}</View>
      : top ? <View style={{ maxHeight: "62%", alignItems: "center", gap: space[4], paddingVertical: space[12], paddingHorizontal: space[16], borderBottomWidth: 1, borderColor: c.border }}>{head}</View>
      : bar ? <WaitingBar theme={theme} waiting={waiting.length} running={running.length} open={open} direct={direct} onPress={() => { if (!open) dismissKeyboard(); if (direct) onInbox(); else setOpen(!open); }} /> : null}
    <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>{children}
      {bar && open && <View testID="waiting-overlay" style={{ position: "absolute", left: 0, right: 0, top: 0, maxHeight: "50%", padding: space[16], borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface0 }}>{lists(id => { setOpen(false); onOpen(id); })}</View>}
    </View>
  </View>;
}

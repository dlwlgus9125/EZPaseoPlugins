// 비서 링. 상태를 모양으로 바꾸고 누름과 가운데 글자를 맡는다. 움직이는 그림은 art.tsx가 그리고 색은 palette.ts 하나에서 온다.
import { Pressable, Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { useMotionEnvironment, useMotionScope } from "../kit/motion";
import { isDarkSurface, space, type, weight } from "../kit/style";
import { ringWord, type RingKind } from "../model";
import { FluidRing, WaveRing, type RingShape } from "./art";
import { Glyph, type GlyphName } from "./glyph";
import { RING_PALETTE } from "./palette";

const GLYPH: Record<RingKind, GlyphName> = { "connection-lost": "unplug", connecting: "loader", "no-secretary": "userX", attention: "message", "needs-check": "alert", working: "play", idle: "message" };
const SHAPE: Record<RingKind, RingShape> = { "connection-lost": "down", "no-secretary": "down", connecting: "transit", attention: "attention", "needs-check": "check", working: "work", idle: "open" };

export function Ring({ theme, kind, waiting, size, small = false, hint, accessibilityLabel, onPress }: {
  theme: PluginScreenProps["theme"]; kind: RingKind; /** 답을 기다리는 것의 수. 주황 표시로 넷까지 보인다 */ waiting: number; size: number;
  /** 머리의 작은 링(48). 글자 없이 그림만 */ small?: boolean; hint?: string; accessibilityLabel: string; onPress(): void;
}) {
  // 줄인 링(200 미만)은 가운데가 좁다. 그림을 빼고 낱말을 한 단계 작게 쓴다.
  const tight = !small && size < 200, dark = isDarkSurface(theme.colors.surface0), palette = RING_PALETTE[dark ? "dark" : "light"], shape = SHAPE[kind];
  const env = useMotionEnvironment(useMotionScope()), foreground = env?.foreground !== false, still = env?.reduceMotion !== false || !foreground;
  const marks = shape === "attention" ? Math.max(1, Math.min(4, waiting)) : 0;
  const center = shape === "down" ? palette.danger : shape === "check" || shape === "attention" && small ? palette.warning : shape === "transit" ? palette.muted : palette.accent;
  return <Pressable testID={small ? "ring-small" : "ring"} accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
    {small ? <WaveRing small shape={shape} marks={marks} palette={palette} size={size} still={still} /> : <FluidRing shape={shape} marks={marks} palette={palette} size={size} still={still} dark={dark} foreground={foreground} />}
    <View pointerEvents="none" style={{ width: size * 0.64, alignItems: "center", gap: tight ? 0 : space[4] }}>
      {!tight && <Glyph name={GLYPH[kind]} color={center} size={small ? 16 : 22} />}
      {!small && <Text numberOfLines={1} style={{ ...(tight ? { ...type.body, fontWeight: weight.strong } : type.heading), color: palette.text }}>{ringWord[kind]}</Text>}
      {!small && hint ? <Text numberOfLines={1} style={{ ...type.caption, color: palette.textMuted }}>{hint}</Text> : null}
    </View>
  </Pressable>;
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, View } from "react-native";
import { HtmlFrame, Icon, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { FLUID_RING_PAGE, fluidRingReply, type FluidRingFrame, type Rgb } from "./fluid-page";
import { waveLayers, type WaveLayer } from "./wave";
import { hasNativeExport, hasPaseoUIExport } from "../kit/host-exports";
import { motion, timing } from "../kit/motion";
import type { RingPalette, RingTone } from "./palette";

// 비서 링의 그림. 큰 링은 물결 띠, 머리의 작은 링은 겹친 물결 선 두 겹이다.
// 누름·가운데 글자·상태 판정은 ring.tsx가 맡고, 여기서는 받은 모양만 그린다.

export type RingShape = "open" | "work" | "attention" | "check" | "down" | "transit" | "read-only" | "off";

/**
 * 모양마다의 그림 값. 앞의 여섯은 물결 띠가, amp·pace는 겹친 물결 선이 쓴다.
 * e 출렁임, speed 흐름, pack 한쪽에 몰려 도는 물마루, brk 끊김, level 밝기, fps 초당 그림 수. amp 물결 높이, pace 도는 시간의 배수(0이면 멈춤).
 */
const LOOKS: Readonly<Record< RingShape, FluidRingFrame["look"] & { tone: RingTone; fps: number; amp: number; pace: number } >> = {
  open: { tone: "calm", e: 0.48, speed: 0.95, pack: 0, brk: 0, level: 0.92, fps: 30, amp: 0.55, pace: 1 },
  work: { tone: "calm", e: 0.82, speed: 1.45, pack: 1, brk: 0, level: 1, fps: 60, amp: 1.25, pace: 0.42 },
  attention: { tone: "calm", e: 0.42, speed: 0.9, pack: 0, brk: 0, level: 0.95, fps: 30, amp: 0.6, pace: 0.9 },
  check: { tone: "warn", e: 0.42, speed: 0.9, pack: 0, brk: 0, level: 0.9, fps: 30, amp: 0.6, pace: 0.9 },
  down: { tone: "danger", e: 0.24, speed: 0.05, pack: 0, brk: 1, level: 0.85, fps: 30, amp: 0.35, pace: 0 },
  transit: { tone: "off", e: 0.5, speed: 1.2, pack: 1, brk: 0, level: 0.9, fps: 30, amp: 0.7, pace: 0.6 },
  "read-only": { tone: "off", e: 0.2, speed: 0.35, pack: 0, brk: 0, level: 0.8, fps: 30, amp: 0.35, pace: 2.5 },
  off: { tone: "off", e: 0.06, speed: 0.12, pack: 0, brk: 0, level: 0.7, fps: 30, amp: 0.12, pace: 0 },
};

interface RingArtProps {
  shape: RingShape;
  /** 확인할 것의 주황 표시 수(0~4). */
  marks: number;
  palette: RingPalette;
  /** 링 상자의 한 변. 그림은 상자보다 조금 크게 나간다. */
  size: number;
  /** 멈춘 그림으로 둔다. */
  still: boolean;
}

/** 웹과 PC에서는 네이티브 움직임이 한 번 돌고 멈춘다. */
const native = hasNativeExport("Platform") && Platform.OS !== "web";
function Wave({ layer, still }: { layer: WaveLayer & { size: number }; still: boolean }) {
  const { turn, breath } = layer;
  const spin = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    spin.setValue(0);
    press.setValue(0);
    if (still) return;
    const loops = [
      ...(turn ? [timing(spin, 1, turn * 1000, native, "linear")] : []),
      ...(breath ? [Animated.sequence([1, 0].map(to => timing(press, to, breath * 1000, native, "inOut")))] : []),
    ].map(animation => Animated.loop(animation));
    loops.forEach(loop => loop.start());
    return () => loops.forEach(loop => loop.stop());
  }, [still, turn, breath, spin, press]);
  return <Animated.View style={{ position: "absolute", opacity: layer.opacity, transform: [
    { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", layer.back ? "-360deg" : "360deg"] }) },
    { scaleX: press.interpolate({ inputRange: [0, 1], outputRange: [1.028, 0.976] }) },
    { scaleY: press.interpolate({ inputRange: [0, 1], outputRange: [0.976, 1.028] }) },
  ] }}><Icon icon={{ svg: layer.svg }} size={layer.size} /></Animated.View>;
}

/** 겹친 물결 선. 모양이 바뀌면 새 그림이 짧게 나타난다. */
export function WaveRing({ shape, marks, palette, size, still, small = false }: RingArtProps & { small?: boolean }) {
  const layers = useMemo(() => {
    const look = LOOKS[shape];
    return waveLayers({ ...palette.wave[look.tone], mark: palette.wave.warn.a }, { amp: look.amp, pace: look.pace, broken: look.brk > 0, marks }, small);
  }, [shape, marks, palette, small]);
  const previous = useRef(shape);
  const settle = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const changed = previous.current !== shape;
    previous.current = shape;
    if (!changed || still) { settle.setValue(1); return; }
    settle.setValue(0);
    const animation = timing(settle, 1, motion.fade, true);
    animation.start();
    return () => animation.stop();
  }, [shape, still, settle]);
  const box = small ? size : size * 1.18, edge = (size - box) / 2;
  return <Animated.View pointerEvents="none" style={{ position: "absolute", left: edge, top: edge, width: box, height: box,
    opacity: settle.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
    transform: [{ scale: settle.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
    {layers.map((layer, index) => <Wave key={index} layer={{ ...layer, size: box }} still={still} />)}
  </Animated.View>;
}

const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];

/**
 * 물결 띠. HtmlFrame 안의 페이지가 그리고, 누름은 받지 않는다.
 * 페이지가 준비되기 전, 그래픽 자원을 잃은 동안, 그릴 수 없는 기기에서는 겹친 물결 선이 그 자리에 있다.
 */
export function FluidRing({ dark, foreground, ...art }: RingArtProps & { dark: boolean; foreground: boolean }) {
  const { shape, marks, palette, size, still } = art;
  const box = Math.round(size * 1.2);
  const message = useMemo((): FluidRingFrame => {
    const { tone, fps, e, speed, pack, brk, level } = LOOKS[shape], { mid, hot, deep } = palette.fluid[tone], { warn } = palette.fluid;
    return { type: "set", size: box, run: !still, fps, dark, marks, look: { e, speed, pack, brk, level },
      colors: { mid: rgb(mid), hot: rgb(hot), deep: rgb(deep), warn: rgb(warn.mid), warnHot: rgb(warn.hot) } };
  }, [shape, marks, palette, dark, box, still]);
  const frame = useRef<HtmlFrameHandle>(null);
  const [state, setState] = useState<"waiting" | "ready" | "failed">("waiting");
  const ready = state === "ready";
  useEffect(() => { if (ready) frame.current?.postMessage(message); }, [ready, message]);
  // 휴대폰은 뒤로 간 앱의 웹 화면을 알리지 않고 끝낼 수 있다. 뒤로 가면 내리고, 돌아오면 다시 띄운다.
  const active = foreground || hasNativeExport("Platform") && Platform.OS === "web";
  useEffect(() => { if (!active) setState(now => now === "failed" ? now : "waiting"); }, [active]);
  // 띠가 나타나는 동안 물결 선은 옅어지고, 다 옅어지면 내린다.
  const cover = useRef(new Animated.Value(1)).current;
  const [covered, setCovered] = useState(true);
  useEffect(() => {
    if (!ready) { cover.setValue(1); setCovered(true); return; }
    if (still) { setCovered(false); return; }
    const animation = timing(cover, 0, motion.fade, true);
    animation.start(result => { if (result?.finished) setCovered(false); });
    return () => animation.stop();
  }, [ready, still, cover]);
  const edge = (size - box) / 2;
  return <>
    {covered && <Animated.View pointerEvents="none" style={{ position: "absolute", width: size, height: size, opacity: cover }}><WaveRing {...art} /></Animated.View>}
    {state !== "failed" && hasPaseoUIExport("HtmlFrame") && <View pointerEvents="none" aria-hidden
      style={{ position: "absolute", left: edge, top: edge, width: box, height: box, opacity: ready ? 1 : 0 }}>
      <HtmlFrame ref={frame} testID="assistant-ring-fluid" html={FLUID_RING_PAGE} autoHeight={false} height={box} scrollEnabled={false} active={active}
        onMessage={value => { const reply = fluidRingReply(value); if (reply) setState(reply === "lost" ? "waiting" : reply); }}
        onError={() => setState("failed")} />
    </View>}
  </>;
}

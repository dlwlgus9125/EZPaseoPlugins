// 복사본. 원본은 plugins/kit/fold.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { motion, timing, useMotionEnvironment, useMotionScope } from "./motion";

export function FoldChevron({ open, color }: { open: boolean; color: string }) {
  const env = useMotionEnvironment(useMotionScope());
  const turn = useRef(new Animated.Value(+open)).current;
  useEffect(() => {
    if (env?.reduceMotion !== false || !env.foreground) { turn.setValue(+open); return; }
    const animation = timing(turn, +open, motion.fold, true, "ease");
    animation.start();
    return () => animation.stop();
  }, [open, env?.reduceMotion, env?.foreground, turn]);
  return <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
    <Icon name="ChevronDown" size={20} color={color} />
  </Animated.View>;
}

export function Fold({ open, children, onSettled }: { open: boolean; children: ReactNode; onSettled?(open: boolean): void }) {
  const env = useMotionEnvironment(useMotionScope());
  const [measured, setMeasured] = useState< number | null >(null);
  const height = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(+open)).current;
  const callback = useRef(onSettled);
  callback.current = onSettled;
  useEffect(() => {
    const target = open ? measured ?? 0 : 0;
    if (env?.reduceMotion !== false || !env.foreground || measured === null) {
      height.setValue(target);
      opacity.setValue(+open);
      if (!open || measured !== null || env?.reduceMotion !== false) callback.current?.(open);
      return;
    }
    const animation = Animated.parallel([
      timing(height, target, motion.fold, false, "ease"),
      timing(opacity, +open, motion.fade, false, "ease"),
    ]);
    animation.start(({ finished }) => { if (finished) callback.current?.(open); });
    return () => animation.stop();
  }, [open, measured, height, opacity, env?.reduceMotion, env?.foreground]);

  return <Animated.View pointerEvents={open ? "auto" : "none"}
    accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    style={{ height: open && (measured === null || env?.reduceMotion !== false) ? undefined : height, opacity, overflow: "hidden" }}>
    <View style={open && (measured === null || env?.reduceMotion !== false) ? undefined : { position: "absolute", top: 0, left: 0, right: 0 }}
      onLayout={event => setMeasured(event.nativeEvent.layout.height)}>
      {children}
    </View>
  </Animated.View>;
}

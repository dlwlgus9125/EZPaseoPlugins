// 복사본. 원본은 plugins/kit/check-reveal.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { motion, timing } from "./motion";

export function CheckReveal({ color, play }: { color: string; play: boolean }) {
  const width = useRef(new Animated.Value(play ? 0 : 16)).current;
  useEffect(() => {
    if (!play) { width.setValue(16); return; }
    width.setValue(0);
    const animation = timing(width, 16, motion.check);
    animation.start();
    return () => animation.stop();
  }, [play, width]);
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, overflow: "hidden" }}>
    <Icon name="Check" size={16} color={color} />
  </Animated.View>;
}

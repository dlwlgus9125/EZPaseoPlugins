// 복사본. 원본은 plugins/kit/press.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, type PressableProps, type View, type ViewStyle } from "react-native";
import { motion, timing, useMotionEnvironment, useMotionScope } from "./motion";
import { pressSize } from "./style";

export function Press({ children, face, pressedColor, focusColor, disabled, ref, accessibilityRole, accessibilityLabel,
  accessibilityState, style, onFocus, onBlur, onPressIn, onPressOut, animateScale = true, ...props }: Omit<PressableProps, "children" | "style"> & {
  children: React.ReactNode;
  style?: ViewStyle;
  accessibilityRole: NonNullable<PressableProps["accessibilityRole"]>;
  accessibilityLabel: string;
  face: ViewStyle;
  pressedColor?: string;
  focusColor?: string;
  animateScale?: boolean;
  ref?: React.Ref<View>;
}) {
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const down = pressed && !disabled;
  const outer: ViewStyle = {
    ...style,
    minHeight: Math.max(pressSize, typeof face.minHeight === "number" ? face.minHeight : 0, typeof style?.minHeight === "number" ? style.minHeight : 0),
    minWidth: Math.max(pressSize, typeof face.minWidth === "number" ? face.minWidth : 0, typeof style?.minWidth === "number" ? style.minWidth : 0),
    ...(focused && focusColor ? { outlineStyle: "solid", outlineWidth: 2, outlineColor: focusColor, borderRadius: face.borderRadius } : {}),
  };
  const feedback = down ? { backgroundColor: pressedColor ?? face.backgroundColor, opacity: 0.8 } : undefined;
  return <Pressable aria-checked={accessibilityState?.checked}
    aria-selected={accessibilityRole === "tab" ? accessibilityState?.selected : undefined}
    aria-pressed={accessibilityRole === "button" ? accessibilityState?.selected : undefined}
    {...props} ref={ref} accessibilityRole={accessibilityRole} accessibilityLabel={accessibilityLabel} accessibilityState={accessibilityState}
    style={animateScale ? outer : () => ({ ...face, ...outer, ...feedback })}
    onFocus={event => { setFocused(true); onFocus?.(event); }}
    onBlur={event => { setFocused(false); setPressed(false); onBlur?.(event); }}
    disabled={disabled}
    onPressIn={event => { setPressed(true); onPressIn?.(event); }}
    onPressOut={event => { setPressed(false); onPressOut?.(event); }}>
    {animateScale ? <ScaledFace face={face} feedback={feedback} down={down}>{children}</ScaledFace> : children}
  </Pressable>;
}

function ScaledFace({ children, face, feedback, down }: {
  children: React.ReactNode; face: ViewStyle; feedback?: ViewStyle; down: boolean;
}) {
  const env = useMotionEnvironment(useMotionScope());
  const scale = useRef(new Animated.Value(1)).current;
  const animate = env?.reduceMotion === false && env.foreground;
  useEffect(() => {
    const target = down ? motion.pressScale : 1;
    if (!animate) { scale.setValue(1); return; }
    const animation = timing(scale, target, motion.press, true);
    animation.start();
    return () => animation.stop();
  }, [down, animate, scale]);

  return <Animated.View style={[face, {
    backgroundColor: face.backgroundColor, ...feedback, transform: [{ scale: animate ? scale : 1 }],
  }]}>{children}</Animated.View>;
}

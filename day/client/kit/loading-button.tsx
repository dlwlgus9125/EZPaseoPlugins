// 복사본. 원본은 plugins/kit/loading-button.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Text } from "react-native";
import { hasNativeExport } from "./host-exports";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { CheckReveal } from "./check-reveal";
import { Press } from "./press";
import { motion, useMotionEnvironment, useMotionScope, useRepeat, type MotionScope } from "./motion";
import { type } from "./style";
import { buttonFace, buttonTextColor } from "./button";

export type LoadingResult = "success" | "failed" | "external";
export type LoadingPhase = "idle" | "pending" | "success";

export function useSuccessDwell(active: boolean, animate: boolean, finish: () => void) {
  const callback = useRef(finish);
  callback.current = finish;
  useEffect(() => {
    if (!active) return;
    if (!animate) { callback.current(); return; }
    const delay = Animated.delay(motion.check + motion.success);
    delay.start(({ finished }) => { if (finished) callback.current(); });
    return () => delay.stop();
  }, [active, animate]);
}

export function LoadingButton({ theme, label, onPress, phase, disabled = false,
  primary = false, visible = true, animateSuccess = true, scope: injectedScope, onSuccess, accessibilityLabel,
  pendingLabel = "보내는 중…", showPendingLabel = false, successLabel = "보냄", fill = false }: {
  theme: PluginScreenProps["theme"];
  compact: boolean;
  label: string;
  onPress(): void | Promise< LoadingResult | void >;
  phase?: LoadingPhase;
  disabled?: boolean;
  primary?: boolean;
  visible?: boolean;
  animateSuccess?: boolean;
  scope?: MotionScope | null;
  onSuccess?(): void;
  accessibilityLabel?: string;
  pendingLabel?: string;
  showPendingLabel?: boolean;
  successLabel?: string;
  /** 고정 단추 줄에서 칸 폭을 채운다(검토 시트). */
  fill?: boolean;
}) {
  const context = useMotionScope();
  const scope = injectedScope ?? context;
  const env = useMotionEnvironment(scope);
  const [local, setLocal] = useState<LoadingPhase>("idle");
  const [width, setWidth] = useState(0);
  const locked = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const status = phase ?? local;
  const animate = visible && env?.reduceMotion === false && env.foreground;
  const spin = useRepeat(scope, "busy", visible && status === "pending" && !showPendingLabel);
  useSuccessDwell(local === "success", animate && animateSuccess, () => {
    locked.current = false;
    setLocal("idle");
    onSuccess?.();
  });
  const busy = status !== "idle";
  const unavailable = busy || disabled;
  const color = buttonTextColor(theme, primary, unavailable);
  const actualLabel = status === "pending" ? pendingLabel : status === "success" ? successLabel : label;
  async function send() {
    if (locked.current || busy || disabled) return;
    locked.current = true;
    const result = onPress();
    if (!result) { locked.current = false; return; }
    if (!phase) setLocal("pending");
    let outcome: LoadingResult | void;
    try { outcome = await result; } catch { outcome = "failed"; }
    if (!alive.current) return;
    if (phase) { locked.current = false; return; }
    if (outcome !== "success") locked.current = false;
    setLocal(outcome === "success" ? "success" : "idle");
  }
  return <Press accessibilityRole="button" accessibilityLabel={busy ? actualLabel : accessibilityLabel ?? label}
    accessibilityState={{ busy: status === "pending", disabled: unavailable }}
    disabled={unavailable} onPress={send}
    onLayout={event => { if (!busy) setWidth(event.nativeEvent.layout.width); }}
    style={{ alignSelf: fill ? "stretch" : "flex-start", flexShrink: 1, width: busy && width ? width : undefined, opacity: disabled && !primary ? 0.45 : 1 }}
    pressedColor={primary && !unavailable ? theme.colors.accent : theme.colors.surface2}
    focusColor={theme.colors.foreground}
    face={buttonFace(theme, primary ? "primary" : "secondary", unavailable)}>
    {status === "success" ? <CheckReveal color={color} play={animate && animateSuccess} /> : spin && hasNativeExport("ActivityIndicator")
      ? <ActivityIndicator size="small" color={color} />
      : <Text style={{ ...type.label, color }} numberOfLines={1}>{actualLabel}</Text>}
  </Press>;
}

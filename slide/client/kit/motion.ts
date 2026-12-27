// 복사본. 원본은 plugins/kit/motion.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing as NativeEasing } from "react-native";
import { hasNativeExport } from "./host-exports";

export const motion = {
  press: 120, pressScale: 0.97, fold: 350, fade: 300, check: 300,
  success: 550, badge: 300, repeat: 1400, progress: 600,
  strike: 300, slide: 300, loader: 300, confetti: 1000,
  projectEntrance: 250, projectOffset: 8, stepBorder: 500,
  confettiPieces: 16, confettiWidth: 6, confettiHeight: 10, confettiRadius: 2,
} as const;

export function timing(value: Animated.Value, toValue: number, duration: number, useNativeDriver = false, easing = "out") {
  const Easing = hasNativeExport("Easing") ? NativeEasing : undefined;
  return Animated.timing(value, {
    toValue, duration, useNativeDriver,
    easing: easing === "ease" ? Easing?.ease : easing === "linear" ? Easing?.linear : easing === "inOut" && Easing
      ? Easing.inOut(Easing.ease) : Easing?.out(Easing.ease),
  });
}

export function useReduceMotion(injected?: boolean): boolean {
  const [system, setSystem] = useState(true);
  useEffect(() => {
    if (injected !== undefined || !hasNativeExport("AccessibilityInfo")) return;
    let current = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", value => {
      changed = true;
      setSystem(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(
      value => { if (current && !changed) setSystem(value); },
      () => { if (current && !changed) setSystem(true); },
    );
    return () => { current = false; subscription.remove(); };
  }, [injected]);
  return injected ?? system;
}

export function useForeground(): boolean {
  const app = hasNativeExport("AppState") ? AppState : undefined;
  const [active, setActive] = useState(!app || app.currentState === "active");
  useEffect(() => {
    if (!app) return;
    const subscription = app.addEventListener("change", state => setActive(state === "active"));
    setActive(app.currentState === "active");
    return () => subscription.remove();
  }, [app]);
  return active;
}

export interface MotionEnvironment {
  reduceMotion: boolean;
  foreground: boolean;
  workspaceOpen: boolean;
  sheetOpen: boolean;
  activeTab: string | null;
}

type RepeatKind = "busy" | "sheet" | "skeleton" | "decoration";
export function createMotionScope() {
  let environment: MotionEnvironment = {
    reduceMotion: true, foreground: true, workspaceOpen: false, sheetOpen: false, activeTab: null,
  };
  const listeners = new Set<() => void>();
  const repeats = new Map<symbol, RepeatKind>();
  let order: symbol[] = [];
  function publish() { listeners.forEach(listener => listener()); }
  return {
    get: () => environment,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update(next: MotionEnvironment) {
      if (Object.keys(next).every(key => next[key as keyof MotionEnvironment] === environment[key as keyof MotionEnvironment])) return;
      environment = next;
      publish();
    },
    repeat(id: symbol, kind: RepeatKind) {
      repeats.set(id, kind);
      order = [...order, id];
      publish();
      return () => {
        repeats.delete(id);
        order = order.filter(candidate => candidate !== id);
        publish();
      };
    },
    owns(id: symbol) {
      if (environment.reduceMotion || !environment.foreground) return false;
      const first = (kind: RepeatKind) => order.find(candidate => repeats.get(candidate) === kind);
      return (first("busy") ?? (environment.sheetOpen ? first("sheet") : first("skeleton") ?? first("decoration"))) === id;
    },
  };
}

export type MotionScope = ReturnType< typeof createMotionScope >;
export const MotionContext = createContext<MotionScope | null>(null);

export function useMotionEnvironment(scope: MotionScope | null) {
  const [, refresh] = useState(0);
  useEffect(() => scope?.subscribe(() => refresh(previous => previous + 1)), [scope]);
  return scope?.get();
}

export function useRepeat(scope: MotionScope | null, kind: RepeatKind, eligible: boolean): boolean {
  const id = useRef(Symbol(kind)).current;
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!scope || !eligible) return;
    const unsubscribe = scope.subscribe(() => refresh(previous => previous + 1));
    const remove = scope.repeat(id, kind);
    return () => { unsubscribe(); remove(); };
  }, [scope, id, kind, eligible]);
  return !!(eligible && scope?.owns(id));
}

export function useMotionScope() {
  return useContext(MotionContext);
}

export function useProjectPulse(eligible: boolean, unscoped = false) {
  const scope = useMotionScope();
  const owns = useRepeat(scope, "decoration", eligible);
  const active = eligible && (scope ? owns : unscoped);
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!active) { opacity.setValue(1); return; }
    const animation = Animated.loop(Animated.sequence([0.35, 1].map(toValue =>
      timing(opacity, toValue, motion.repeat / 2, true, "inOut"))));
    animation.start();
    return () => animation.stop();
  }, [active, opacity]);
  return opacity;
}

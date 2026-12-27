// 복사본. 원본은 plugins/kit/keyboard.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 휴대폰 키보드. Android는 edge-to-edge라 키보드가 떠도 창이 줄지 않으므로, 허브가 직접 그리는 입력칸은 겹친 만큼 스스로 올린다.
// Paseo의 AgentChat은 호스트가 이미 들어 올린다. 그 둘레에는 KeyboardInset을 쓰지 않는다(두 번 올라간다).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, Platform, StatusBar, View } from "react-native";
import { hasNativeExport } from "./host-exports";

const available = () => hasNativeExport("Keyboard") && !(hasNativeExport("Platform") && Platform.OS === "web");

/** 열린 키보드를 닫는다. 키보드가 없는 환경에서는 아무것도 하지 않는다. */
export const dismissKeyboard = () => { if (available()) Keyboard.dismiss(); };

/**
 * 설정 화면처럼 호스트가 스크롤을 맡은 곳에서는, 키보드가 떠 있을 때의 첫 누름이 키보드만 내리고 단추까지 오지 않는다. 그 누름을 받는다.
 * 우리가 그리는 스크롤에는 이것 대신 keyboardShouldPersistTaps="handled"를 쓴다.
 */
export function FirstTap({ onPress, children }: { onPress(): void; children: ReactNode }) {
  const from = useRef<[number, number] | null>(null);
  return <View onTouchStart={({ nativeEvent: { pageX, pageY } }) => { from.current = available() && Keyboard.isVisible() ? [pageX, pageY] : null; }}
    onTouchEnd={({ nativeEvent: { pageX, pageY } }) => { const at = from.current; from.current = null; if (at && Math.hypot(pageX - at[0], pageY - at[1]) < 10) onPress(); }}>{children}</View>;
}

/**
 * 열린 키보드의 윗변(창 기준 y). 닫혀 있거나 웹이면 null이다.
 * 한계: Android(API 30 이상)의 RN 0.81은 열린 채 높이만 바뀌면 이벤트를 보내지 않아 처음 윗변이 남는다(ReactRootView.checkForKeyboardEvents).
 */
export function useKeyboard(): number | null {
  const [top, setTop] = useState(() => available() && Keyboard.isVisible() ? Keyboard.metrics()?.screenY ?? null : null);
  useEffect(() => {
    if (!available()) return;
    // Will*과 ChangeFrame은 iOS에만 온다. ChangeFrame은 닫힐 때도 오므로 열려 있을 때만 받는다.
    const subscriptions = [
      ...(["keyboardWillShow", "keyboardDidShow"] as const).map(name => Keyboard.addListener(name, event => setTop(event.endCoordinates.screenY))),
      ...(["keyboardWillChangeFrame", "keyboardDidChangeFrame"] as const).map(name => Keyboard.addListener(name, event =>
        setTop(current => current === null ? null : event.endCoordinates.screenY))),
      ...(["keyboardWillHide", "keyboardDidHide"] as const).map(name => Keyboard.addListener(name, () => setTop(null))),
    ];
    return () => { for (const subscription of subscriptions) subscription.remove(); };
  }, []);
  return top;
}

/** 아래끝이 bottom인 상자가 윗변이 top인 키보드와 겹치는 높이. */
export const keyboardOverlap = (bottom: number, top: number) => Math.max(0, bottom - top);

/**
 * 화면 맨 아래에 붙은 입력 상자를 감싸, 키보드와 겹친 높이만큼 아래에 빈 칸을 둔다.
 * 빈 칸까지 품은 바깥 상자의 아래끝을 잰다. 내용은 빈 칸만큼 올라가지만 바깥 아래끝은 그대로라, 다시 재도 여백이 흔들리지 않는다.
 */
export function KeyboardInset({ children }: { children: ReactNode }) {
  const top = useKeyboard();
  const box = useRef< View >(null);
  const [overlap, setOverlap] = useState(0);
  const latest = useRef(0);
  const measure = () => {
    // 늦게 도착한 지난 측정은 버린다.
    const turn = ++latest.current;
    if (top === null) { setOverlap(0); return; }
    // Android의 measureInWindow는 상태 표시줄 아래를 0으로 보지만(RootViewUtil.getViewportOffset) 키보드의 screenY는 창 맨 위가 0이다.
    // currentHeight는 RN이 시작할 때 읽은 값이다. 접기·펴기나 회전으로 보이는 프레임의 위쪽이 달라지면 그 차이만큼 어긋날 수 있다.
    const origin = hasNativeExport("StatusBar") ? StatusBar.currentHeight ?? 0 : 0;
    box.current?.measureInWindow((_x, y, _width, height) => {
      if (turn === latest.current) setOverlap(keyboardOverlap(y + height + origin, top));
    });
  };
  useEffect(measure, [top]);
  const inset = top === null ? 0 : overlap;
  // 자리가 모자라도 바깥 상자가 부모 아래로 넘치지 않게 줄인다. 넘치면 잰 값이 빈 칸을 따라 커진다.
  // 여백이 있을 때만 줄이면 아래끝이 여백 유무에 따라 달라져 측정이 왕복하므로 늘 같은 스타일을 쓴다.
  return <View ref={box} onLayout={measure} style={{ flexShrink: 1, minHeight: 0 }}>
    {children}
    {inset > 0 && <View testID="keyboard-inset" style={{ height: inset }} />}
  </View>;
}

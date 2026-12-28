import { Platform } from "react-native";

/** 웹 화면(PC 앱의 좁은 창)에서 쌓은 겹을 걷는다. */
export function historyBack(count: number): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  window.history.go(-count);
  return true;
}

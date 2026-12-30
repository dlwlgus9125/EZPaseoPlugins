import { Platform } from "react-native";
import type { HubTrail } from "./host-history";

const trailKey = "ez-hub:trail";
const isWeb = () => Platform.OS === "web" && typeof window !== "undefined";

/** Restore only the trail for the hub entry the browser actually reloaded. */
export function readHubTrail(): HubTrail | undefined {
  if (!isWeb()) return;
  try {
    const step = new URLSearchParams(window.location.search).get("param.hubStep");
    const trail: HubTrail = JSON.parse(window.sessionStorage.getItem(trailKey) ?? "null");
    if (step && trail?.switched && Array.isArray(trail.stack) && trail.stack.at(-1)?.step === step) return trail;
  } catch { /* Storage may be disabled. The live stack still works. */ }
}

export function saveHubTrail(trail: HubTrail) {
  if (!isWeb()) return;
  try {
    if (trail.switched && trail.stack.every(visit => visit.step)) window.sessionStorage.setItem(trailKey, JSON.stringify(trail));
    else window.sessionStorage.removeItem(trailKey);
  } catch { /* Storage may be disabled. */ }
}

/** 웹 화면(PC 앱의 좁은 창)에서 쌓은 겹을 걷는다. */
export function historyBack(count: number): boolean {
  if (!isWeb()) return false;
  window.history.go(-count);
  return true;
}

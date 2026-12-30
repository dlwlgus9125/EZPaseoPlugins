import { useEffect, useMemo } from "react";
import { DeviceEventEmitter, Platform } from "react-native";
import { hubHistory, hubHistoryVersion } from "./host-history";
import { historyBack, readHubTrail, saveHubTrail } from "./web";

// Installations share one app stack. A bundle update can leave the old controller in memory.
const app = globalThis as typeof globalThis & { ezHubHistory?: ReturnType<typeof hubHistory> };
if (app.ezHubHistory?.version !== hubHistoryVersion) {
  app.ezHubHistory = hubHistory({
    native: Platform.OS === "android",
    restored: readHubTrail(),
    save: saveHubTrail,
    back(count) {
      if (Platform.OS !== "android") return historyBack(count);
      DeviceEventEmitter.emit("hardwareBackPress");
      return true;
    },
  });
}
const history = app.ezHubHistory;

export function useHubNavigation(front: boolean, hostId: string, step: string | undefined, enteredFromSidebar: boolean, innerLayer: boolean) {
  const visit = useMemo(() => ({ hostId, step, enteredFromSidebar, innerLayer }), [hostId, step, enteredFromSidebar, innerLayer]);
  useEffect(() => {
    if (!front) return;
    history.arrive(visit);
    return () => history.blur(visit);
  }, [front, visit]);
  return {
    push: (host: string, open: (step: string) => void) => history.push(visit, host, open),
    pop: (count: number) => history.pop(visit, count),
    hardwareBack: (local: boolean) => history.hardwareBack(visit, local),
  };
}

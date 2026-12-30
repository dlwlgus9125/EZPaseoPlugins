export type HubVisit = { hostId: string; step?: string; enteredFromSidebar: boolean; innerLayer?: boolean };
export type HubTrail = { stack: HubVisit[]; switched: boolean };
export const hubHistoryVersion = 2;

let serial = 0;
const session = Math.random().toString(36).slice(2);
export const newHubStep = () => `${session}-${++serial}`;
const sameSlot = (a: HubVisit | undefined, b: HubVisit) => a === b || a?.step !== undefined && a.step === b.step;

/** Track the hub routes that actually came to the front. An Android step is only
 * sent from the expected route, after any preceding step has reached it. */
export function hubHistory({ native, back, restored, save }: {
  native: boolean; back(count: number): boolean; restored?: HubTrail; save?(trail: HubTrail): void;
}) {
  let stack = restored?.stack.slice() ?? [], front: HubVisit | undefined, switched = restored?.switched ?? false;
  let opening: { step: string; switchHost: boolean } | undefined;
  let target: number | undefined, expected: HubVisit | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined, expires: ReturnType<typeof setTimeout> | undefined;
  let dispatching = false;
  const top = () => stack.at(-1);
  const record = () => save?.({ stack, switched });
  const clear = () => { clearTimeout(timer); clearTimeout(expires); target = undefined; expected = undefined; opening = undefined; };
  // An interrupted navigation unlocks the next action without sending any input.
  const unlockLater = () => { clearTimeout(expires); expires = setTimeout(clear, 1500); };

  function advance() {
    const from = top(), to = target;
    if (!from || from !== front || to === undefined) return;
    const distance = stack.length - 1 - to;
    if (distance <= 0 || (native && to === -1 && stack.length === 1 && !from.enteredFromSidebar)) { clear(); return; }
    const count = native ? 1 : distance;
    const next = stack.at(-1 - count);
    expected = next;
    timer = setTimeout(() => {
      if (front !== from || target !== to) return;
      if (!next) {
        // This is the last known hub. There is no further automatic input.
        clear(); stack = []; switched = false; record();
      } else unlockLater();
      dispatching = true;
      try { if (!back(count)) clear(); } finally { dispatching = false; }
    }, 0);
  }

  return {
    version: hubHistoryVersion,
    arrive(visit: HubVisit) {
      front = visit;
      if (visit === top()) return;
      if (opening && opening.step === visit.step) {
        switched ||= opening.switchHost;
        stack.push(visit);
        clear(); record();
        return;
      }
      const at = stack.findIndex(one => sameSlot(one, visit));
      if (at < 0) { clear(); stack = [visit]; switched = false; record(); return; }
      // Paseo's header picker replaces this route and copies its parameters.
      // The host can change without moving backwards in the stack.
      if (at === stack.length - 1) {
        switched ||= stack[at]!.hostId !== visit.hostId;
        stack[at] = visit;
        clear(); record();
        return;
      }
      // An ordinary Back starts unwinding only when it leaves the host's first screen.
      // A tab selection or an unwind already in progress keeps its destination.
      const leavingRoot = switched && !top()?.innerLayer;
      const nextTarget = target === undefined ? (leavingRoot ? -1 : at) : sameSlot(expected, visit) ? target : at;
      clear();
      stack.length = at + 1;
      stack[at] = visit;
      record();
      if (nextTarget < at) { target = nextTarget; advance(); }
    },
    blur(visit: HubVisit) { if (front === visit) front = undefined; },
    push(visit: HubVisit, hostId: string, open: (step: string) => void) {
      if (front !== visit || opening || target !== undefined) return;
      const switchHost = visit.hostId !== hostId;
      if (switchHost) {
        const at = stack.findLastIndex(one => one.hostId === hostId);
        if (at >= 0) { target = at; advance(); return; }
      }
      const step = newHubStep();
      opening = { step, switchHost };
      unlockLater();
      try { open(step); } catch (error) { clear(); throw error; }
    },
    pop(visit: HubVisit, count: number) {
      if (!switched) return false;
      if (front === visit && !opening && target === undefined && count > 0) {
        target = Math.max(0, stack.length - 1 - count);
        advance();
      }
      return true;
    },
    hardwareBack(visit: HubVisit, local: boolean): boolean | undefined {
      if (dispatching) return false;
      if (front === visit && (opening || target !== undefined)) return true;
      if (switched && !local) return false; // Paseo takes the first step, as it does for ← and ×.
    },
  };
}

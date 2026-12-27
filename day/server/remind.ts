// 때가 된 알림을 고른다. 꺼져 있던 동안(또는 PC가 자던 동안) 지난 것은 보내지 않는다.
import type { Ledger, Reminder } from "../shared/ledger";
import { clockLabel, nextAt, period, repeatLabel } from "../shared/time";

/** 이만큼 늦은 것까지는 제때로 본다. */
export const GRACE = 2 * 60_000;
/** 보낼 알림과, 차례를 다음으로 넘긴 장부. 한 번짜리를 놓치면 missed로 목록에 남긴다. */
export function takeDue(ledger: Ledger, now: string, offset: number): { ledger: Ledger; due: Reminder[] } {
  const due: Reminder[] = [], clock = Date.parse(now), late = (one: Reminder) => {
    // 되풀이하는 것은 마지막 차례만 본다. 며칠 꺼져 있었어도 하나다.
    const next = nextAt(one.repeat, now, offset), last = one.repeat.kind === "once" || !next ? Date.parse(one.nextDueAt) : Date.parse(next) - period(one.repeat);
    return clock - last > GRACE;
  };
  const reminders = ledger.reminders.map(one => {
    if (one.removed || one.state !== "active" || Date.parse(one.nextDueAt) > clock) return one;
    const missed = late(one), next = nextAt(one.repeat, now, offset); if (!missed) due.push(one);
    return next ? { ...one, nextDueAt: next } : { ...one, state: missed ? "missed" as const : "sent" as const, updatedAt: now };
  });
  return reminders.some((one, index) => one !== ledger.reminders[index]) ? { ledger: { ...ledger, reminders }, due } : { ledger, due };
}
/** 오전 9:30 · 매일 */
export const noticeBody = ({ repeat, nextDueAt }: Reminder, offset: number) => [clockLabel(nextDueAt, offset), ...(repeat.kind === "once" ? [] : [repeatLabel(repeat)])].join(" · ");

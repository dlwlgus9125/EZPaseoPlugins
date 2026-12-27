// 날짜와 시각 계산. 시계를 읽지 않는다. 지금(ISO)과 시간대(UTC보다 앞선 분)를 받는다.
export type Repeat = { kind: "once"; at: string } | { kind: "daily"; time: string } | { kind: "weekly"; time: string; weekday: number };
const MINUTE = 60_000, DAY = 86_400_000, week = "일월화수목금토";
const local = (at: string, offset: number) => new Date(Date.parse(at) + offset * MINUTE);

/** 그 시간대의 날짜. 2026-12-27 */
export const dayOf = (at: string, offset: number) => local(at, offset).toISOString().slice(0, 10);
export const dayAfter = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
/** 그 날 그 시각의 순간. 있을 수 없는 날짜나 시각이면 null. */
export function instant(day: string, time: string, offset: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const date = new Date(`${day}T${time}:00Z`); if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  return new Date(date.getTime() - offset * MINUTE).toISOString();
}
/** 적는 칸에 보이는 모양. 2026-12-27 09:30 */
export const written = (at: string, offset: number) => local(at, offset).toISOString().slice(0, 16).replace("T", " ");
export const readWritten = (text: string, offset: number) => { const [day = "", time = "", more] = text.trim().split(/\s+/); return more ? null : instant(day, time, offset); };

/** 지금보다 뒤의 첫 차례. 한 번짜리가 이미 지났으면 null. */
export function nextAt(repeat: Repeat, now: string, offset: number): string | null {
  if (repeat.kind === "once") return Date.parse(repeat.at) > Date.parse(now) ? new Date(repeat.at).toISOString() : null;
  for (let day = dayOf(now, offset), left = 8; left; left--, day = dayAfter(day, 1)) {
    const at = instant(day, repeat.time, offset)!;
    if (Date.parse(at) > Date.parse(now) && (repeat.kind === "daily" || weekday(day) === repeat.weekday)) return at;
  }
  return null;
}
export const period = (repeat: Repeat) => repeat.kind === "weekly" ? 7 * DAY : DAY;
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** 오전 7:31 */
export function clockLabel(at: string, offset: number) { const date = local(at, offset), hour = date.getUTCHours(); return `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${String(date.getUTCMinutes()).padStart(2, "0")}`; }
/** 12월 27일(일) */
export function dayLabel(day: string) { const date = new Date(`${day}T00:00:00Z`); return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일(${week[date.getUTCDay()]})`; }
export const whenLabel = (at: string, offset: number) => `${dayLabel(dayOf(at, offset))} ${clockLabel(at, offset)}`;
export const repeatLabel = (repeat: Repeat) => repeat.kind === "once" ? "한 번" : repeat.kind === "daily" ? "매일" : `매주 ${week[repeat.weekday]}요일`;

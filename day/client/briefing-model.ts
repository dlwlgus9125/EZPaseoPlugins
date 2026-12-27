// 위쪽 칸(제목, 한마디, 오늘 일정)에 무엇을 적을지 정한다. 그리는 것은 briefing.tsx.
import type { Day } from "../shared/rpc";
import { clockLabel, dayOf, weekday } from "../shared/time";

type State = "not-made" | "reading" | "read" | "not-connected" | "error";
const labels = { "not-made": "아직 안 만듦", reading: "읽는 중", "not-connected": "연결 안 됨", error: "읽지 못함" }, sessions = { running: "실행 중", done: "끝남", "timed-out": "시간 초과", failed: "실패" };

function headline(state: State, { setting }: Day, today: string, events: number, todos: number): string {
  if (state === "reading") return "오늘 일정 읽는 중";
  if (state === "error") return "오늘 일정 읽기 실패";
  if (state === "not-connected") return "구글 캘린더 연결 안 됨";
  if (state === "not-made") return !setting.enabled ? "오늘 일정 미확인" : !setting.includeWeekends && [0, 6].includes(weekday(today)) ? "주말 아침 브리핑 건너뜀" : `오늘 일정 읽기 예정 · ${setting.time}`;
  return events && todos ? `오늘 일정 ${events}개, 할 일 ${todos}개` : events ? `오늘 일정 ${events}개` : todos ? `오늘 일정 없음 · 할 일 ${todos}개` : "오늘 일정과 할 일 없음";
}

/** left: 남은 할 일의 수. 체크를 누른 순간의 수라 화면이 센다. */
export function briefingModel(day: Day, now: string, left: number) {
  const { offset, setting } = day, today = dayOf(now, offset), brief = day.brief?.day === today ? day.brief : null, result = brief?.result, time = (at: string) => clockLabel(at, offset);
  const state: State = !brief ? "not-made" : brief.state === "running" ? "reading" : brief.state === "done" && result ? result.calendarStatus : "error", read = state === "read" ? result! : null, first = read?.tomorrow?.first, date = new Date(`${today}T00:00:00Z`);
  const events = [...read?.events ?? []].sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start)).map(one => ({ title: one.title, time: one.allDay ? "종일" : `${time(one.start)} – ${time(one.end)}` }));
  return {
    state, date: `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`, headline: headline(state, day, today, events.length, left),
    session: brief?.state ?? "not-made", sessionLabel: `${brief?.state === "done" ? `${time(brief.endedAt!)}에 만듦 · ` : ""}${brief ? sessions[brief.state] : "아직 안 만듦"}`,
    /** 읽지 못했으면 "다시 읽기", 아직이면 "지금 읽기" */
    retry: state === "error", readNow: state === "not-made", enable: state === "not-made" && !setting.enabled,
    summary: state === "reading" ? "오늘 일정을 읽는 중입니다" : result?.summary ?? null,
    calendar: {
      status: read ? `${time(brief!.endedAt!)}에 읽음` : labels[state as Exclude<State, "read">], events, empty: read && !events.length ? "오늘 일정 없음" : null,
      message: state === "error" ? "캘린더에서 오늘 일정을 읽지 못했습니다." : state === "not-connected" ? "구글 캘린더가 연결되어 있지 않습니다." : null,
      tomorrow: first ? `내일 · ${first.allDay ? "종일" : time(first.start)} ${first.title}${read!.tomorrow!.count > 1 ? ` 외 ${read!.tomorrow!.count - 1}개` : ""}` : null,
    },
    footer: setting.enabled ? `매일 ${setting.time}에 읽습니다. 시각은 이 플러그인의 설정에서 바꿉니다.` : null,
  };
}
export type BriefingModel = ReturnType<typeof briefingModel>;

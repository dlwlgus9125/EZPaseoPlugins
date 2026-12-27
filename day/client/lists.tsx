// 화면 아래쪽의 목록 하나: 할 일, 알림·예약, 메모.
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import type { Change, Todo } from "../shared/ledger";
import type { Day } from "../shared/rpc";
import { dayAfter, dayLabel, dayOf, repeatLabel, whenLabel } from "../shared/time";
import { Editor, type Editing } from "./editor";
import { Button } from "./kit/button";
import { CheckReveal } from "./kit/check-reveal";
import { FailureLine } from "./kit/failure-line";
import { motion, timing, useMotionEnvironment, useMotionScope } from "./kit/motion";
import type { Theme } from "./kit/parts";
import { Press } from "./kit/press";
import { Segment } from "./kit/segment";
import { isDarkSurface, pressTarget, radius, space, type } from "./kit/style";
import { Ring } from "./ring";

export type List = "todo" | "sched" | "memo";
/** 체크를 누른 뒤 저장되기까지. 그동안은 누른 대로 보인다. */
export type Toggle = { done: boolean; phase: "sending" | "failed" };
export const shownDone = (todo: Todo, toggle?: Toggle) => toggle?.phase === "sending" ? toggle.done : todo.doneAt !== null;
export type Removed = { kind: Change["kind"]; id: string; text: string };

export function Lists({ theme, compact, day, now, list, toggles, removed, pending, onList, onChange, onToggle }: {
  theme: Theme; compact: boolean; day: Day; now: string; list: List; toggles: ReadonlyMap<string, Toggle>; removed: Removed | null; pending: boolean;
  onList(list: List): void; onChange(change: Change): Promise<string | undefined>; onToggle(todo: Todo): void;
}) {
  const c = theme.colors, body = { ...type.body, color: c.foreground }, muted = { ...type.caption, color: c.foregroundMuted }, today = dayOf(now, day.offset);
  const [editing, setEditing] = useState<Editing | null>(null), [failure, setFailure] = useState<string | null>(null);
  const due = ({ dueDate }: Todo) => !dueDate ? "" : dueDate < today ? `${dueDate === dayAfter(today, -1) ? "어제" : dayLabel(dueDate)}까지 · 지남` : dueDate === today ? "오늘까지" : dueDate === dayAfter(today, 1) ? "내일" : dayLabel(dueDate);
  const done = day.todos.filter(one => shownDone(one, toggles.get(one.id))).length, notes = [...day.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // 보내지 못한 알림이 맨 위, 그다음은 가까운 때부터
  const rows = [...day.reminders.map(one => ({ id: one.id, text: one.text, at: one.nextDueAt, missed: one.state === "missed", about: one.state === "missed" ? "알림 · 보내지 못함" : `알림 · ${repeatLabel(one.repeat)}`, reminder: one })),
    ...day.schedules.map(one => ({ id: one.id, text: one.text, at: one.at, missed: false, about: ["예약 작업", one.project].filter(Boolean).join(" · "), reminder: undefined }))].sort((a, b) => Number(b.missed) - Number(a.missed) || Date.parse(a.at) - Date.parse(b.at));
  const counts = { todo: day.todos.length - done, sched: rows.length, memo: notes.length }, tabs: [List, string][] = [["todo", "할 일"], ["sched", "알림·예약"], ["memo", "메모"]];
  const undo = removed && { todo: "todo", reminder: "sched", note: "memo" }[removed.kind] === list ? removed : null, nothing = !day.todos.length && !rows.length && !notes.length && !removed;
  const empty = { todo: !day.todos.length && "할 일이 없습니다.", sched: !rows.length && "알림과 예약이 없습니다.", memo: !notes.length && "메모가 없습니다." }[list], add = { todo: ["할 일 추가", "todo"], sched: ["알림 추가", "reminder"], memo: ["메모 추가", "note"] } as const;

  return <View style={{ padding: space[16], gap: space[12], backgroundColor: c.surface1, borderRadius: radius.card }}>
    <Segment theme={theme} compact={compact} value={list} motion onSelect={next => { setFailure(null); onList(next); }} options={tabs.map(([value, label]) => ({ value, label: counts[value] ? `${label} ${counts[value]}` : label, accessibilityLabel: label }))} />
    {nothing ? <Text style={body}>할 일·알림·메모가 아직 없습니다.</Text> : <>
      {undo && <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}><Text style={{ ...muted, flex: 1 }}>{`지웠습니다 · ${undo.text}`}</Text>
        <Button theme={theme} compact={compact} label="되돌리기" disabled={pending} motion onPress={async () => setFailure(await onChange({ op: "restore", kind: undo.kind, id: undo.id }) ?? null)} /></View>}
      {undo && failure && <FailureLine theme={theme} compact={compact} text={failure} />}
      {list !== "memo" && <Text accessibilityRole="header" style={{ ...type.heading, color: c.foreground }}>{list === "todo" ? "할 일" : "알림"}</Text>}
      {empty ? <Text style={body}>{empty}</Text> : null}
      {list === "todo" && day.todos.map(one => <TodoRow key={one.id} theme={theme} todo={one} due={due(one)} toggle={toggles.get(one.id)} onToggle={() => onToggle(one)} onEdit={() => setEditing({ kind: "todo", row: one })} editing={editing?.row === one} />)}
      {list === "todo" && day.todos.length > 0 && <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ring theme={theme} total={day.todos.length} done={done} />
        {done === day.todos.length && <CheckReveal color={c.statusSuccess} play={false} />}
        <Text style={muted} accessibilityLiveRegion="polite">{done < day.todos.length ? `남은 할 일 ${day.todos.length - done}개` : "오늘 할 일 완료"}</Text>
      </View>}
      {list === "sched" && rows.map(one => <Pressable key={one.id} accessibilityRole="button" accessibilityLabel={one.text} accessibilityState={{ expanded: !!one.reminder && editing?.row === one.reminder, disabled: !one.reminder }} disabled={!one.reminder}
        onPress={() => one.reminder && setEditing({ kind: "reminder", row: one.reminder })} style={{ ...pressTarget, gap: 12, flexDirection: "row" }}>
        <Text style={{ ...muted, width: compact ? 104 : 148 }}>{whenLabel(one.at, day.offset)}</Text>
        <View style={{ flex: 1, minWidth: 0, gap: 8 }}><Text style={body}>{one.text}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{one.missed ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.statusDanger }} /> : null}<Text style={{ ...muted, flex: 1 }}>{one.about}</Text></View></View>
      </Pressable>)}
      {list === "memo" && notes.map(one => <Pressable key={one.id} accessibilityRole="button" accessibilityLabel={one.text} accessibilityState={{ expanded: editing?.row === one }} onPress={() => setEditing({ kind: "note", row: one })} style={{ ...pressTarget, flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Text numberOfLines={2} style={{ ...body, flex: 1 }}>{one.text}</Text><Text style={muted}>{dayLabel(dayOf(one.createdAt, day.offset))}</Text></Pressable>)}
    </>}
    <Button theme={theme} compact={compact} label={add[list][0]} disabled={pending} motion onPress={() => setEditing({ kind: add[list][1] })} />
    {editing && <Editor theme={theme} compact={compact} editing={editing} offset={day.offset} onSave={onChange} onRemove={() => onChange({ op: "remove", kind: editing.kind, id: editing.row!.id })} onClose={() => setEditing(null)} />}
  </View>;
}

function TodoRow({ theme, todo, due, toggle, editing, onToggle, onEdit }: { theme: Theme; todo: Todo; due: string; toggle?: Toggle; editing: boolean; onToggle(): void; onEdit(): void }) {
  const c = theme.colors, muted = { ...type.caption, color: c.foregroundMuted }, done = shownDone(todo, toggle), busy = toggle?.phase === "sending";
  return <View style={{ gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, opacity: done ? 0.45 : 1 }}>
      <Press accessibilityRole="checkbox" accessibilityLabel={todo.text} accessibilityState={{ checked: done, disabled: busy, busy }} disabled={busy} onPress={onToggle} style={{ flex: 1 }} pressedColor={c.surface2} focusColor={c.foreground}
        face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: radius.control }}><TodoMarks theme={theme} text={todo.text} done={done} /></Press>
      <Text style={muted}>{due}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="고치기·지우기" disabled={busy} accessibilityState={{ expanded: editing, disabled: busy }} onPress={onEdit} style={{ padding: 8, ...pressTarget, alignItems: "center", justifyContent: "center" }}>
        <View style={{ flexDirection: "row", gap: 3 }}>{[0, 1, 2].map(index => <View key={index} style={{ width: 3, height: 3, borderRadius: 4, backgroundColor: c.foregroundMuted }} />)}</View>
      </Pressable>
    </View>
    {toggle?.phase === "failed" && <Text accessibilityLiveRegion="polite" style={{ ...muted, color: c.statusDanger }}>저장에 실패하여 변경을 되돌렸습니다. 다시 시도하십시오.</Text>}
  </View>;
}

/** 체크 칸과 글. 방금 끝낸 것은 줄이 그어지는 움직임을 보인다. */
function TodoMarks({ theme, text, done }: { theme: Theme; text: string; done: boolean }) {
  const c = theme.colors, env = useMotionEnvironment(useMotionScope()), play = env?.reduceMotion === false && env.foreground, before = useRef(done), width = useRef(new Animated.Value(0)).current, [drawing, setDrawing] = useState(false);
  useEffect(() => {
    const checked = done && !before.current; before.current = done;
    if (!play || !checked) { setDrawing(false); return; }
    width.setValue(0); setDrawing(true);
    const animation = timing(width, 1, motion.strike); animation.start(({ finished }) => { if (finished) setDrawing(false); });
    return () => animation.stop();
  }, [done, play, width]);
  return <>
    <View style={{ width: 20, height: 20, borderRadius: space[4], borderWidth: 1, alignItems: "center", justifyContent: "center", borderColor: c.foregroundMuted, backgroundColor: c.surface0 }}>{done && <CheckReveal color={isDarkSurface(c.surface0) ? c.foreground : c.accent} play={!!play && drawing} />}</View>
    <View style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}><View>
      <Text style={{ ...type.body, color: c.foreground, textDecorationLine: done && !drawing ? "line-through" : "none" }}>{text}</Text>
      {drawing && <Animated.View style={{ position: "absolute", top: type.body.lineHeight / 2, left: 0, height: 2, backgroundColor: c.foreground, width: width.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }} />}
    </View></View>
  </>;
}

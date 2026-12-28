// 내 하루 화면. 장부는 서버에 있고, 바뀔 때마다 전체를 받아 그린다.
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { openExternalUrl, type PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { Change, Todo } from "../shared/ledger";
import { changeRpc, daySubscription, readRpc, settingRpc, type Day } from "../shared/rpc";
import { Agenda, Heading, Summary } from "./briefing";
import { briefingModel } from "./briefing-model";
import { FailureLine } from "./kit/failure-line";
import { createMotionScope, MotionContext, useForeground, useReduceMotion } from "./kit/motion";
import { useRpc, useSubscription } from "./kit/own-client";
import { readWidth, space, type } from "./kit/style";
import { Lists, shownDone, type List, type Removed, type Toggle } from "./lists";

const lists: List[] = ["todo", "sched", "memo"], NOT_SAVED = "저장하지 못했습니다. 다시 눌러 주세요.", CONNECT = "https://claude.ai/settings/connectors";

export function DayPage({ theme, compact, list: wantedList }: { theme: PluginScreenProps["theme"]; compact: boolean; list?: string }) {
  const c = theme.colors, change = useRpc(changeRpc), setting = useRpc(settingRpc), read = useRpc(readRpc);
  const [day, setDay] = useState<Day | null>(null), take = useCallback((next: Day) => setDay(before => before && before.rev > next.rev ? before : next), []), link = useSubscription(daySubscription, {}, take);
  const [list, setList] = useState<List>("todo"), [toggles, setToggles] = useState<ReadonlyMap<string, Toggle>>(new Map()), [removed, setRemoved] = useState<Removed | null>(null), [pending, setPending] = useState(false), [failure, setFailure] = useState<string | null>(null);
  // 알림을 누르면 그 목록이 열린다.
  useEffect(() => { const wanted = lists.find(one => one === wantedList); if (wanted) setList(wanted); }, [wantedList]);
  const [now, setNow] = useState(() => new Date().toISOString()); useEffect(() => { const timer = setInterval(() => setNow(new Date().toISOString()), 20_000); return () => clearInterval(timer); }, []);
  const [scope] = useState(createMotionScope), reduceMotion = useReduceMotion(), foreground = useForeground(); useEffect(() => scope.update({ reduceMotion, foreground, workspaceOpen: false, sheetOpen: false, activeTab: null }), [scope, reduceMotion, foreground]);

  /** 저장하지 못한 까닭을 돌려준다. */
  async function save(call: () => Promise<{ day: Day; error?: string }>): Promise<string | undefined> {
    setPending(true);
    try { const out = await call(); take(out.day); return out.error; } catch { return NOT_SAVED; } finally { setPending(false); }
  }
  async function onChange(input: Change) {
    const row = input.op === "remove" && day ? [...day.todos, ...day.notes, ...day.reminders].find(one => one.id === input.id) : undefined, wrong = await save(() => change(input));
    if (!wrong) setRemoved(row ? { kind: input.kind, id: row.id, text: row.text } : null); return wrong;
  }
  /** 체크는 먼저 그어 보이고, 저장하지 못하면 되돌린다. */
  async function onToggle(todo: Todo) {
    const done = todo.doneAt === null, put = (next?: Toggle) => setToggles(before => { const all = new Map(before); if (next) all.set(todo.id, next); else all.delete(todo.id); return all; });
    put({ done, phase: "sending" });
    try { const out = await change({ op: done ? "done" : "undone", kind: "todo", id: todo.id }); take(out.day); put(out.error ? { done, phase: "failed" } : undefined); } catch { put({ done, phase: "failed" }); }
  }
  const page = { flex: 1, minHeight: 0, paddingTop: 12, backgroundColor: c.surface0 } as const;
  if (!day) return <View testID="day-page" style={page}>{link.status === "error" || link.status === "closed" ? <View style={{ padding: space[24] }}><FailureLine theme={theme} compact={compact} text="장부를 불러오지 못했습니다." /></View> : null}</View>;
  const model = briefingModel(day, now, day.todos.filter(one => !shownDone(one, toggles.get(one.id))).length);
  return <MotionContext.Provider value={scope}><View testID="day-page" style={page}>
    <ScrollView style={{ flex: 1, marginHorizontal: 12, marginBottom: 12, backgroundColor: c.surface0, borderRadius: 12 }} contentContainerStyle={{ padding: compact ? space[16] : space[24] }} keyboardShouldPersistTaps="handled">
      <View style={{ width: "100%", maxWidth: readWidth, alignSelf: "center", gap: space[24] }}>
        <Heading theme={theme} compact={compact} model={model} pending={pending} failure={failure} onRead={async () => setFailure(await save(() => read({})) ?? null)} onEnable={async () => setFailure(await save(() => setting({ enabled: true })) ?? null)} />
        {model.summary && <Summary theme={theme} text={model.summary} />}
        <Agenda theme={theme} compact={compact} model={model} onConnect={() => void openExternalUrl(CONNECT)} />
        <Lists theme={theme} compact={compact} day={day} now={now} list={list} toggles={toggles} removed={removed} pending={pending} onList={setList} onChange={onChange} onToggle={onToggle} />
        {model.footer && <Text style={{ ...type.caption, color: c.foregroundMuted }}>{model.footer}</Text>}
      </View>
    </ScrollView>
  </View></MotionContext.Provider>;
}

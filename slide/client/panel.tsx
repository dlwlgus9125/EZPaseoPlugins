import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Keyboard, Platform, Pressable, StatusBar, Text, View } from "react-native";
import { useActionScope, useHosts, useRpc, useWorkspace, useWorkspaceLayout, type PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { HtmlFrame, Icon, ScrollView, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { z } from "zod";
import { currentConversation } from "./kit/active-conversation";
import { noteSchema, targetSchema, type DeckRow, type DeckView, type Edit, type Note } from "../shared/deck";
import { assetRpc, dropNoteRpc, editRpc, fontRpc, noteRpc, panelParams, sendRpc, undoRpc } from "../shared/rpc";
import { imageMime, sendBytes } from "./bytes";
import { useDeck, useDecks } from "./link";
import { goBack, useBack } from "./kit/back";
import { Button } from "./kit/button";
import { Field } from "./kit/field";
import { FormSheet } from "./kit/form-sheet";
import { useKeyboard } from "./kit/keyboard";
import { Press } from "./kit/press";
import { pressTarget, radius, type } from "./kit/style";
import { initialPosition, type Arrange, type PageInput, type PageOutput, type Position, type Scene, type Selection, type Spot } from "./page";
import { html } from "./page.gen";

type Props = PluginWorkspacePanelProps<z.output<typeof panelParams>>;
type Theme = Props["theme"];
type Sheet = "decks" | "colors" | "notes" | { id: string } | { compose: Spot; id?: string };
type Batch = { slide: string; edits: Edit[]; rev?: number };
type Ledger = { view?: DeckView; missing: boolean; saved: number; batches: Batch[]; lane: Promise<void> };
const persisted = z.object({
  name: z.string(), slide: z.string(), agentId: z.string().optional(),
  position: z.object({ zoom: z.number(), dx: z.number(), dy: z.number(),
    selected: z.union([z.array(targetSchema), targetSchema.nullable().transform(target => target ? [target] : [])]),
    draft: z.object({ target: targetSchema, html: z.string(), before: z.string(), active: z.boolean() }).nullable() }),
  memo: z.object({ compose: noteSchema.pick({ target: true, spot: true, about: true }), id: z.string().optional(), text: z.string() }).optional(),
});
/** 닫은 시트의 적던 메모. 탭을 닫았다 다시 열어도 앱이 켜져 있는 동안 남는다. */
const memoDrafts = new Map<string, string>();
const noteState = { kept: "모아 둠", sent: "보냄", done: "완료" };
let fontBytes: Promise<Uint8Array> | undefined;

function Watch({ dir, name, receive, broken }: {
  dir: string; name: string; receive(view: DeckView | null, first: boolean): void; broken(value: boolean): void;
}) {
  const seen = useRef(-1);
  const lost = useDeck(dir, name, (view, attempt) => {
    const first = seen.current !== attempt;
    seen.current = attempt;
    receive(view, first);
    broken(false);
  });
  useEffect(() => { if (lost) broken(true); }, [lost]);
  return null;
}

type ToolIcon = NonNullable<React.ComponentProps<typeof Icon>["name"]>;
const arrangement: { how: Arrange; label: string; icon: ToolIcon }[] = [
  { how: "left", label: "왼쪽", icon: "AlignStartVertical" },
  { how: "center", label: "가운데", icon: "AlignCenterVertical" },
  { how: "right", label: "오른쪽", icon: "AlignEndVertical" },
  { how: "top", label: "위", icon: "AlignStartHorizontal" },
  { how: "middle", label: "중간", icon: "AlignCenterHorizontal" },
  { how: "bottom", label: "아래", icon: "AlignEndHorizontal" },
  { how: "spread-x", label: "가로 간격", icon: "AlignHorizontalSpaceBetween" },
  { how: "spread-y", label: "세로 간격", icon: "AlignVerticalSpaceBetween" },
];
const ordering: typeof arrangement = [
  { how: "forward", label: "앞으로", icon: "BringToFront" },
  { how: "backward", label: "뒤로", icon: "SendToBack" },
];
const arrangeCell = { width: pressTarget.minWidth, flexShrink: 1 };

function Tool({ theme, label, icon, children, disabled, onPress }: {
  theme: Theme; label: string; icon?: ToolIcon; children?: ReactNode; disabled?: boolean; onPress(): void;
}) {
  const c = theme.colors;
  return <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
    disabled={disabled} onPress={onPress} pressedColor={c.surface2} focusColor={disabled ? "transparent" : c.foreground}
    face={{ ...pressTarget, alignItems: "center", justifyContent: "center", paddingHorizontal: 7, borderRadius: radius.control, opacity: disabled ? 0.4 : 1 }}>
    {icon ? <Icon name={icon} size={18} color={c.foreground} /> : children}
  </Press>;
}

function ArrangeTool({ theme, label, icon, disabled, onPress }: {
  theme: Theme; label: string; icon: ToolIcon; disabled?: boolean; onPress(): void;
}) {
  const c = theme.colors;
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
    disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => ({ minHeight: pressTarget.minHeight, alignItems: "center", justifyContent: "center",
      borderRadius: radius.control, opacity: disabled ? 0.4 : 1, backgroundColor: pressed ? c.surface2 : undefined,
      ...(focused && !disabled ? { outlineStyle: "solid", outlineWidth: 2, outlineColor: c.foreground } : {}) })}>
    <Icon name={icon} size={18} color={c.foreground} />
  </Pressable>;
}

export function SlidePanel(props: Props) {
  const dir = useWorkspace(props.workspaceId, item => item.directory);
  return dir ? <EditorPanel key={dir} {...props} dir={dir} /> : null;
}

function EditorPanel({ dir, workspaceId, params, revision, tab, theme, host, layout: { compact }, navigation }: Props & { dir: string }) {
  const c = theme.colors;
  const edit = useRpc(editRpc), undo = useRpc(undoRpc), asset = useRpc(assetRpc), font = useRpc(fontRpc);
  const putNote = useRpc(noteRpc), dropNote = useRpc(dropNoteRpc), sendNotes = useRpc(sendRpc);
  const restored = useRef(persisted.safeParse(tab.state).data);
  const [rows, setRows] = useState<{ decks: DeckRow[]; last: Record<string, string> }>();
  const [name, setName] = useState(restored.current?.name ?? "");
  const [slide, setSlide] = useState(restored.current?.slide ?? "");
  const [updated, update] = useState(0), refresh = () => update(n => n + 1);
  const [ready, setReady] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [arranging, setArranging] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(restored.current?.memo ?? null), [text, setText] = useState(restored.current?.memo?.text ?? "");
  const [problem, setProblem] = useState(""), [broken, setBroken] = useState(false);
  const [sheetError, setSheetError] = useState(""), [saving, setSaving] = useState(false);
  const [frameWidth, setFrameWidth] = useState(0);
  const frame = useRef<HtmlFrameHandle>(null), epoch = useRef(0), seen = useRef(0);
  // 뜨는 동안의 바탕도 앱의 색이다. 바뀌면 프레임을 다시 띄우므로 처음 한 번만 정한다.
  const [first] = useState(() => html.replace(/--surface:[^;]+/, "--surface:" + c.surface0));
  const box = useRef<View>(null), keyboard = useKeyboard();
  const finishId = useRef(0), afterFinish = useRef<{ id: number; run(): void } | null>(null);
  const ledgers = useRef(new Map<string, Ledger>());
  const positions = useRef(new Map<string, Position>());
  const lastRoute = useRef(""), lastPersisted = useRef("");
  const launch = useRef(-1), failureTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const memoDraft = useRef(memoDrafts), record = useRef(restored.current);
  const front = !!useActionScope("front");
  const connection = useHosts().find(one => one.serverId === host.id)?.status;
  const current = useRef("");
  const post = (message: PageInput) => frame.current?.postMessage(message);
  function focusEditor() {
    if (Platform.OS !== "web") return;
    const iframe = (box.current as unknown as HTMLElement | null)?.querySelector("iframe");
    if (!iframe?.getClientRects().length) return;
    const focused = iframe.ownerDocument.activeElement;
    if (focused?.matches('input,textarea,select,[role="textbox"]') || (focused as HTMLElement | null)?.isContentEditable) return;
    iframe.focus({ preventScroll: true });
    post({ type: "focus" });
  }
  const lost = useDecks(dir, setRows);
  const state = name ? getLedger(name) : undefined;
  const view = state?.view;
  const active = view?.slides.find(one => one.id === slide) ?? view?.slides[0];
  const key = JSON.stringify([name, active?.id ?? ""]);
  current.current = key;
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const [openedFrom] = useState(() => restored.current?.agentId ?? currentConversation(workspaceLayout));
  const targetAgent = params.agentId ?? openedFrom;
  const kept = view?.notes.filter(note => note.state === "kept") ?? [];
  // 끝난 메모의 번호는 마지막으로 보낸 묶음의 것만 자리에 남긴다. 쌓이면 슬라이드를 가린다. 나머지는 목록에 있다.
  const lastSent = view?.notes.reduce((last, note) => note.sentAt && note.sentAt > last ? note.sentAt : last, "") ?? "";

  function getLedger(deck: string) {
    let ledger = ledgers.current.get(deck);
    if (!ledger) {
      ledger = { batches: [], missing: false, saved: 0, lane: Promise.resolve() };
      ledgers.current.set(deck, ledger);
    }
    return ledger;
  }
  function trim(ledger: Ledger) {
    ledger.batches = ledger.batches.filter(batch => batch.rev === undefined || !ledger.view || batch.rev > ledger.view.rev);
  }
  function receive(next: DeckView | null, first: boolean) {
    const ledger = getLedger(name);
    ledger.missing = !next;
    if (next && (first || !ledger.view || next.rev >= ledger.view.rev)) {
      // 연결을 다시 건 첫 판을 기준으로 삼고 이전 연결에서 확인한 저장을 비운다.
      if (first && ledger.view && next.rev < ledger.view.rev) ledger.batches = ledger.batches.filter(batch => batch.rev === undefined);
      ledger.view = next;
      trim(ledger);
    }
    refresh();
  }
  function fail(reason: unknown) {
    const message = (reason instanceof Error ? reason.message : String(reason)).replace(/^Transport not connected.*/s, "연결이 끊겨 저장하지 못했습니다.");
    setProblem(message || "저장하지 못했습니다.");
    clearTimeout(failureTimer.current);
    failureTimer.current = setTimeout(() => setProblem(""), 3400);
  }
  /** 빈 값(undefined)이 하나라도 섞이면 Paseo는 모든 워크스페이스의 탭 배치를 지운다. JSON으로 한 번 돌려 걸러 낸다. */
  function save(next: z.output<typeof persisted>) {
    record.current = { ...next, agentId: openedFrom };
    tab.setState(JSON.parse(JSON.stringify(record.current)));
  }
  function persist(route: string, position: Position) {
    const [deck, page] = JSON.parse(route) as [string, string];
    if (!deck || !page) return;
    const next = { ...(record.current?.name === deck ? record.current : {}), name: deck, slide: page, position };
    const packed = JSON.stringify(next);
    if (lastPersisted.current === packed) return;
    lastPersisted.current = packed;
    save(next);
  }
  function changeDeck(deck: string) {
    post({ type: "finish" });
    setSelection(null);
    setArranging(false);
    setSheet(null);
    setName(deck);
    const page = restored.current?.name === deck ? restored.current.slide : "";
    setSlide(page);
    setBroken(false);
  }
  useEffect(() => {
    if (!rows || launch.current === revision) return;
    const prior = launch.current < 0;
    launch.current = revision;
    const wanted = params.name ?? rows.last[targetAgent ?? ""] ?? rows.decks[0]?.name ?? "";
    const saved = restored.current;
    if (prior && saved?.name && !params.name && rows.decks.some(row => row.name === saved.name)) {
      positions.current.set(JSON.stringify([saved.name, saved.slide]), saved.position);
      return;
    }
    if (wanted !== name) changeDeck(wanted);
  }, [rows, revision]);
  const available = rows?.decks[0]?.name;
  useEffect(() => {
    if (!name && available) changeDeck(available);
  }, [available, name]);
  useEffect(() => {
    if (!front) post({ type: "flush" });
  }, [front]);
  useEffect(() => {
    if (ready && !sheet) focusEditor();
  }, [ready, front, sheet]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", mode => { if (mode !== "active") post({ type: "flush" }); });
    return () => { sub.remove(); clearTimeout(failureTimer.current); };
  }, []);
  const scene = useMemo<Scene>(() => {
    const assets = Object.fromEntries(Object.entries(view?.assets ?? {}).map(([path, version]) =>
      [path, version === null ? null : JSON.stringify([name, path, version])]));
    return {
      key, size: view?.size ?? [1280, 720], html: active?.html ?? null, theme: view?.theme ?? "", assets, seen: seen.current,
      notes: view?.notes.filter(note => note.slide === active?.id && (note.state !== "done" || note.sentAt === lastSent)) ?? [],
      edits: state?.batches.filter(batch => batch.slide === active?.id).flatMap(batch => batch.edits) ?? [],
      problem: active?.problems[0] ?? view?.problems[0] ?? (state?.missing ? "슬라이드 폴더가 사라졌습니다."
        : rows && !rows.decks.length ? "슬라이드가 없습니다."
        : view && !active ? "쪽이 없습니다." : ""),
    };
  }, [key, name, view, active, updated, ready, rows]);
  useEffect(() => {
    if (!ready) return;
    post({ type: "surface", background: c.surface0, foreground: c.foreground, accent: c.accent });
  }, [ready, c.surface0, c.foreground, c.accent]);
  useEffect(() => {
    if (!ready) return;
    const changed = lastRoute.current !== scene.key;
    lastRoute.current = scene.key;
    const position = positions.current.get(scene.key) ?? initialPosition;
    post(changed ? { type: "scene", scene, restore: position } : { type: "scene", scene });
    if (changed) persist(scene.key, position);
  }, [ready, scene]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fontBytes ??= font({}).catch(error => { fontBytes = undefined; throw error; });
    void fontBytes.then(bytes => { if (active) sendBytes(post, "font", bytes, "font/woff2"); }, () => {});
    return () => { active = false; };
  }, [ready, font]);

  useEffect(() => {
    if (!ready || Platform.OS !== "android") return;
    if (keyboard === null) { post({ type: "keyboard", top: null }); return; }
    // measureInWindow는 상태 표시줄 아래가 0이고 자판의 윗변은 창 맨 위가 0이다(kit/keyboard.tsx).
    box.current?.measureInWindow((_x, y) => post({ type: "keyboard", top: keyboard - y - (StatusBar.currentHeight ?? 0) }));
  }, [ready, keyboard]);

  function openSheet(next: Sheet | null) {
    post({ type: "finish" });
    if (composing) Keyboard.dismiss();
    setSheetError("");
    setSheet(next);
  }
  function draftKey(spot: Spot, id?: string) { return JSON.stringify([dir, key, id ?? spot.target ?? spot.spot]); }
  function compose({ target, spot, about }: Spot, note?: Note) {
    const place = { target, spot, about };
    setText(memoDraft.current.get(draftKey(place, note?.id)) ?? note?.text ?? "");
    openSheet({ compose: place, id: note?.id });
  }
  function onMessage(raw: unknown) {
    const message = raw as PageOutput;
    if (message.type === "ready") {
      lastRoute.current = "";
      seen.current = 0;
      setReady(++epoch.current);
      return;
    }
    if (message.type === "finished") {
      const action = afterFinish.current;
      if (action?.id === message.request) { afterFinish.current = null; action.run(); }
      return;
    }
    if (message.type === "asset") {
      const version = epoch.current;
      const [deck] = JSON.parse(message.key) as [string];
      void asset({ dir, name: deck, path: message.path }).then(bytes => {
        if (epoch.current === version) {
          if (!bytes.length) post({ type: "asset-error", key: message.key });
          else sendBytes(post, message.key, bytes, imageMime(message.path));
        }
      }, () => { if (epoch.current === version) post({ type: "asset-error", key: message.key }); });
      return;
    }
    if (message.type === "edit") {
      const [deck, page] = JSON.parse(message.key) as [string, string];
      if (!deck || !page) return;
      const ledger = getLedger(deck), batch: Batch = { slide: page, edits: message.edits };
      seen.current = Math.max(seen.current, message.id);
      ledger.batches.push(batch);
      refresh();
      ledger.lane = ledger.lane.then(async () => {
        try {
          const answer = await edit({ dir, name: deck, slide: page, edits: batch.edits,
            ...(message.nudgeId ? { nudgeId: message.nudgeId } : {}) });
          if (answer.error) throw Error(answer.error);
          batch.rev = answer.rev;
          ledger.saved = answer.rev;
          trim(ledger);
        } catch (error) {
          ledger.batches = ledger.batches.filter(item => item !== batch);
          if (message.key === current.current) {
            batch.edits.forEach(one => post({ type: "rejected", key: message.key, edit: one }));
            fail(error);
          }
        } finally {
          refresh();
        }
      });
    } else if (message.type === "state") {
      const previous = positions.current.get(message.key);
      positions.current.set(message.key, message.position);
      if (message.key === current.current) {
        if (!message.selection || message.selection.count === 1 && (previous?.selected.length ?? 0) > 1) setArranging(false);
        setSelection(message.selection);
        persist(message.key, message.position);
      }
    } else if (message.key === current.current) {
      if (message.type === "note") compose(message.spot);
      if (message.type === "show-note") openSheet({ id: message.id });
    }
  }
  function go(page: string) {
    post({ type: "finish" });
    setSelection(null);
    setArranging(false);
    setSlide(page);
    focusEditor();
  }
  useBack(() => {
    const position = positions.current.get(key);
    if (position?.draft?.active) { post({ type: "finish" }); return true; }
    if (sheet) { setSheet(null); return true; }
    if (arranging) { setArranging(false); return true; }
    if (position?.selected.length) { post({ type: "clear" }); return true; }
    if (goBack(workspaceId)) return true;
    if (targetAgent && navigation) { navigation.openAgent({ agentId: targetAgent }); return true; }
    return false;
  });
  function revert() {
    if (!ready || !state || !view || saving || state.batches.length) return;
    focusEditor();
    setSaving(true);
    const id = ++finishId.current;
    afterFinish.current = { id, run() {
      void state.lane.then(async () => {
        try {
          // 누를 때 보던 판을 되돌린다. 그 뒤에 온 것은 방금 끝낸 내 저장만 친다.
          const baseRev = Math.max(view.rev, state.saved);
          const answer = await undo({ dir, name, baseRev });
          if (answer.error) throw Error(answer.error);
          const [deck, page] = JSON.parse(current.current) as [string, string];
          if (answer.slide && deck === name && answer.slide !== page) go(answer.slide);
        } catch (error) { fail(error); }
        finally { setSaving(false); }
      });
    } };
    post({ type: "finish", request: id });
  }

  async function memoAction(run: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setSheetError("");
    try { await run(); }
    catch (error) { setSheetError(error instanceof Error ? error.message : String(error)); }
    finally { setSaving(false); }
  }
  async function dispatch(ids: string[]) {
    if (!targetAgent) throw Error("요청을 보낼 대화가 없습니다.");
    const answer = await sendNotes({ dir, name, ids, agentId: targetAgent });
    if (answer.error) throw Error(answer.error);
  }
  const note = sheet && typeof sheet === "object" && "id" in sheet ? view?.notes.find(one => one.id === sheet.id) : undefined;
  const composing = sheet && typeof sheet === "object" && "compose" in sheet ? sheet : null;
  // 메모를 적는 채로 앱이 내려가도 다시 열면 그 칸이 이어진다.
  useEffect(() => {
    if (!record.current || !composing && !record.current.memo) return;
    lastPersisted.current = "";
    save({ ...record.current, memo: composing ? { ...composing, text } : undefined });
  }, [composing, text]);
  function saveNote(now: boolean) {
    if (!active || !composing || !text.trim()) return;
    void memoAction(async () => {
      const answer = await putNote({ dir, name, slide: note?.slide ?? active.id, id: composing.id, ...composing.compose, text: text.trim() });
      if (answer.error || !answer.note) throw Error(answer.error ?? "메모를 저장하지 못했습니다.");
      const saved = answer.note;
      const id = draftKey(composing.compose, composing.id);
      if (now) {
        try { await dispatch([saved.id]); }
        catch (error) {
          setSheet({ compose: composing.compose, id: saved.id });
          memoDraft.current.set(draftKey(composing.compose, saved.id), text);
          memoDraft.current.delete(id);
          throw error;
        }
      }
      memoDraft.current.delete(id);
      Keyboard.dismiss();
      setSheet(null);
    });
  }
  const index = view?.slides.findIndex(one => one.id === active?.id) ?? -1;
  const disconnected = connection === "offline" || connection === "error" || broken || lost;
  const notice = problem || (state?.missing && active ? "슬라이드 폴더가 사라졌습니다." : disconnected ? "연결이 끊겼습니다." : "");
  const title = view?.title ?? rows?.decks.find(deck => deck.name === name)?.title ?? "슬라이드";
  const label = { ...type.label, color: c.foreground };
  const muted = { ...type.caption, color: c.foregroundMuted };
  const button = (labelText: string, onPress: () => void, disabled = false, primary = false) =>
    <Button theme={theme} compact={compact} label={labelText} onPress={onPress} disabled={disabled} variant={primary ? "primary" : "secondary"} />;
  function editFromTool(message: PageInput) {
    post(message);
    focusEditor();
  }
  const many = (selection?.count ?? 0) > 1;
  const sheetTitle = sheet === "decks" ? "슬라이드" : sheet === "colors" ? "색" : composing || note ? "메모" : "메모 목록";
  const actions = composing ? <>
    {button("지금 요청", () => saveNote(true), saving || !text.trim() || !targetAgent, true)}
    {button("모아 두기", () => saveNote(false), saving || !text.trim())}
  </> : sheet === "notes" && kept.length ? button("보내기 " + Math.min(50, kept.length),
    () => void memoAction(async () => { await dispatch(kept.slice(0, 50).map(one => one.id)); }), saving || !targetAgent, true)
    : note?.state === "kept" ? <>
      {button("고치기", () => compose(note, note), saving)}
      {button("삭제", () => void memoAction(async () => {
        const answer = await dropNote({ dir, name, id: note.id });
        if (answer.error) throw Error(answer.error);
        // 답을 기다리는 동안 닫았으면 다시 열지 않는다.
        setSheet(now => now === sheet ? "notes" : now);
      }), saving)}
    </> : null;
  return <View testID="slide-panel" style={{ flex: 1, minHeight: 0, backgroundColor: c.surface0 }}>
    {!!name && <Watch key={name} dir={dir} name={name} receive={receive} broken={setBroken} />}
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, borderBottomColor: c.border, borderBottomWidth: 1 }}>
      <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
        {(rows?.decks.length ?? 0) > 1
          ? <Press accessibilityRole="button" accessibilityLabel="슬라이드 선택" onPress={() => openSheet("decks")}
              pressedColor={c.surface2} focusColor={c.foreground}
              style={{ alignSelf: "flex-start", maxWidth: "100%" }}
              face={{ minHeight: 44, alignItems: "center", flexDirection: "row", gap: 4, borderRadius: radius.control }}>
              <Text numberOfLines={1} style={{ ...label, flexShrink: 1 }}>{title}</Text><Icon name="ChevronDown" size={15} color={c.foregroundMuted} />
            </Press>
          : <Text numberOfLines={1} style={label}>{title}</Text>}
      </View>
      <Text style={{ ...muted, fontVariant: ["tabular-nums"] }}>{index < 0 ? "0/0" : (index + 1) + "/" + view!.slides.length}</Text>
      <Tool theme={theme} label="이전 쪽" icon="ChevronLeft" disabled={index <= 0} onPress={() => go(view!.slides[index - 1]!.id)} />
      <Tool theme={theme} label="다음 쪽" icon="ChevronRight" disabled={!view || index + 1 >= view.slides.length} onPress={() => go(view!.slides[index + 1]!.id)} />
      <Tool theme={theme} label="되돌리기" icon="Undo2" disabled={!view?.canUndo || !!state?.batches.length || saving} onPress={revert} />
      <Tool theme={theme} label="메모 목록" icon="List" disabled={!view} onPress={() => openSheet("notes")} />
    </View>
    <View ref={box} style={{ flex: 1, minHeight: 0, marginHorizontal: Platform.OS === "android" ? 20 : 0 }}
      onLayout={event => setFrameWidth(event.nativeEvent.layout.width)}>
      <ScrollView horizontal scrollEnabled={false} bounces={false} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
        contentContainerStyle={{ width: frameWidth || "100%", height: "100%" }}>
        <HtmlFrame ref={frame} html={first} fill scrollEnabled={false} testID="slide-editor"
          onMessage={onMessage} onError={error => fail(error.message || "편집 화면을 불러오지 못했습니다.")} />
      </ScrollView>
    </View>
    {!!notice && <View pointerEvents="none" style={{ position: "absolute", top: 55, left: 16, right: 16, alignItems: "center" }}>
      <Text accessibilityLiveRegion="polite" style={{ ...muted, textAlign: "center", paddingVertical: 5,
        paddingHorizontal: 10, borderRadius: radius.control, backgroundColor: c.surface1 }}>{notice}</Text>
    </View>}
    <View style={{ height: 49, flexDirection: "row", justifyContent: "center", alignItems: "center",
      borderTopWidth: selection ? 1 : 0, borderColor: c.border, backgroundColor: selection ? c.surface1 : c.surface0 }}>
      {selection && arranging ? <>
        <View style={arrangeCell}>
          <ArrangeTool theme={theme} label="배치 닫기" icon="ChevronLeft" onPress={() => { setArranging(false); focusEditor(); }} />
        </View>
        {(many ? arrangement : [...arrangement.slice(0, 6), ...ordering]).map(({ how, label, icon }, i) =>
          <View key={how} style={{ ...arrangeCell, marginLeft: i === 3 || i === 6 ? 6 : 0 }}>
            <ArrangeTool theme={theme} label={label} icon={icon} disabled={many && i >= 6 && selection.count < 3}
              onPress={() => editFromTool({ type: "arrange", how })} />
          </View>)}
      </> : selection && <>
      {!many && selection.fontSize !== null && <>
        <Tool theme={theme} label="글자 크기 줄이기" onPress={() => editFromTool({ type: "font-size", delta: -2 })}><Text style={label}>−</Text></Tool>
        <Text style={{ ...label, textAlign: "center", minWidth: 24, fontVariant: ["tabular-nums"] }}>{selection.fontSize}</Text>
        <Tool theme={theme} label="글자 크기 늘리기" onPress={() => editFromTool({ type: "font-size", delta: 2 })}><Text style={label}>+</Text></Tool>
        <Tool theme={theme} label="색" icon="Palette" disabled={!selection.colors.length} onPress={() => openSheet("colors")} />
      </>}
      <Tool theme={theme} label="배치" icon="AlignStartVertical" onPress={() => { setArranging(true); focusEditor(); }} />
      <Tool theme={theme} label="요소 삭제" icon="Trash2" onPress={() => editFromTool({ type: "remove" })} />
      {!many && <Tool theme={theme} label="메모 쓰기" icon="MessageSquare" onPress={() => post({ type: "note" })} />}
      </>}
    </View>
    {sheet && <FormSheet theme={theme} compact={compact} title={sheetTitle} error={sheetError}
      onClose={() => { if (!saving) openSheet(null); }} actions={actions}>
      {composing ? <Field key={draftKey(composing.compose, composing.id)} accessibilityLabel="메모" autoFocus multiline maxLength={4000}
        placeholder="메모" value={text} onChangeText={value => { memoDraft.current.set(draftKey(composing.compose, composing.id), value); setText(value); }}
        placeholderTextColor={c.foregroundMuted} style={{ minHeight: 96, color: c.foreground, textAlignVertical: "top" }} />
        : sheet === "decks" ? rows?.decks.map(row => <Button key={row.name} theme={theme} compact={compact}
          label={row.title} variant={row.name === name ? "primary" : "secondary"} onPress={() => changeDeck(row.name)} fill />)
        : sheet === "colors" ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {selection?.colors.map(({ name, color }) => <Press key={name} accessibilityRole="button" accessibilityLabel={"색 " + name.slice(2)}
            onPress={() => { post({ type: "color", name }); setSheet(null); }} pressedColor={c.surface2} focusColor={c.foreground}
            face={{ ...pressTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.control }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: color, borderWidth: 1, borderColor: c.border }} />
          </Press>)}
        </View>
        : note ? <View style={{ gap: 8 }}>
          <Text style={muted}>{note.no} · {noteState[note.state]}</Text>
          {!!note.about && <Text style={muted}>{note.about}</Text>}
          <Text style={label}>{note.text}</Text>
          {!!note.reply && <Text style={label}>{note.reply}</Text>}
        </View>
        : view?.notes.length ? view.notes.map(one => <Press key={one.id} accessibilityRole="button"
          accessibilityLabel={"메모 " + one.no} onPress={() => openSheet({ id: one.id })} pressedColor={c.surface2} focusColor={c.foreground}
          face={{ ...pressTarget, justifyContent: "center", paddingHorizontal: 8, paddingVertical: 6, gap: 3, borderRadius: radius.control }}>
          <Text style={muted}>{one.no} · {noteState[one.state]}</Text>
          <Text style={label}>{one.text}</Text>
          {!!one.reply && <Text style={muted}>{one.reply}</Text>}
        </Press>) : <Text style={muted}>메모가 없습니다.</Text>}
    </FormSheet>}
  </View>;
}

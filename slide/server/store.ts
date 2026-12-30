import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { deckName, deckViewSchema, type Deck, type DeckRow, type DeckView, type Edit, type Note } from "../shared/deck";
import { orderAttribute } from "../shared/order";
import { changed, createDeck, deckFolder, deckRows, message, missing, putText, readDeck, sameFiles, stampOf, workspace, type Files, type Snapshot } from "./files";
import { editPage, inspect, textOf } from "./html";
import { bookPath, changeBook, dataFolder, emptyHistory, emptyNotes, historySchema, notesSchema, readBook } from "./journal";
import { ownership } from "./ownership";
import { changesOf, recover, releaseNotes, remember, type Cell } from "./protection";

type Notes = ReturnType<typeof emptyNotes>;
type List = { decks: DeckRow[]; last: string | null };
type NoteInput = Pick<Note, "slide" | "target" | "spot" | "about" | "text"> & { id?: string };
type Send = (body: string, messageId: string) => Promise<void>;
type BookCache<T> = { stamp: string; data: T };
type State = {
  dir: string; name: string; book: string; rev: number; snapshot?: Snapshot; view: DeckView | null;
  cells: Cell[]; listeners: Set<(view: DeckView | null) => void>;
  partial?: { files: Files; problem: string; since: number };
  /** 아직 읽지 못한 쪽. 답변이 끝나도 이 쪽의 고침은 읽힐 때까지 지킨다. */
  unsure(slide: string): boolean;
  /** 마지막으로 다 읽은 때의 파일 상태. 같으면 폴링이 다시 읽지 않는다. */
  settled: boolean; polled?: string;
  sending: Set<string>; queue: Promise<unknown>;
  notesCache?: BookCache<Notes>; historyCache?: BookCache<ReturnType<typeof emptyHistory>>;
};
type ListState = { listeners: Set<(list: List) => void>; previous: string };
const noteFile = "notes.json", historyFile = "history.json", revisionFile = "revision.json";
const revisionSchema = z.number().int().nonnegative(), emptyRevision = () => 0;
const deckKey = (dir: string, name: string) => JSON.stringify(process.platform === "win32" ? [dir.toLowerCase(), name.toLowerCase()] : [dir, name]);

export function openStore(home = dataFolder(), now = Date.now) {
  const states = new Map<string, State>(), lists = new Map<string, Map<string, ListState>>();
  const owners = ownership(home);
  const turns = new Map<string, { dir: string; token: number }>(), ended = new Set<number>();
  let sequence = 0;
  function state(dir: string, name: string) {
    dir = workspace(dir); name = deckName.parse(name);
    const key = deckKey(dir, name);
    let one = states.get(key);
    if (!one) {
      const book = bookPath(home, dir, name);
      let rev = 0;
      try { rev = readBook(book, revisionFile, revisionSchema, emptyRevision).data; }
      catch (error) { console.error("[슬라이드 판]", message(error)); }
      one = { dir, name, book, rev, view: null, cells: [], unsure: () => false, settled: false, listeners: new Set(), sending: new Set(), queue: Promise.resolve() };
      states.set(key, one);
    }
    return one;
  }

  const loadNotes = (one: State) => readBook(one.book, noteFile, notesSchema, emptyNotes).data;
  const writeNotes = <R>(one: State, update: (old: Notes) => { data: Notes; result: R }) => changeBook(one.book, noteFile, notesSchema, emptyNotes, update);
  const history = (one: State) => readBook(one.book, historyFile, historySchema, emptyHistory).data;
  const bump = (one: State) => Math.max(one.rev + 1, now());

  function cached<T>(one: State, file: string, cache: BookCache<T> | undefined, read: (one: State) => T) {
    let stamp = "";
    try {
      const stat = fs.lstatSync(path.join(one.book, file), { bigint: true });
      stamp = [stat.ino, stat.mtimeNs, stat.ctimeNs, stat.size].join(":");
    } catch (error) { if (!missing(error)) throw error; }
    return cache?.stamp === stamp ? cache : { stamp, data: read(one) };
  }

  function nextRevision(one: State) {
    try {
      return changeBook(one.book, revisionFile, revisionSchema, emptyRevision, old => {
        const rev = Math.max(old + 1, bump(one));
        return { data: rev, result: rev };
      });
    } catch (error) { console.error("[슬라이드 판]", message(error)); return bump(one); }
  }

  function project(one: State, snapshot: Snapshot, problems: string[] = []) {
    const issues = [...snapshot.problems, ...problems];
    let notes: Note[] = [], canUndo = false;
    try {
      one.notesCache = cached(one, noteFile, one.notesCache, loadNotes);
      notes = one.notesCache.data.notes;
    } catch (error) { issues.push(message(error)); }
    try {
      one.historyCache = cached(one, historyFile, one.historyCache, history);
      const old = one.historyCache.data;
      canUndo = old.frames.length > 0; one.rev = Math.max(one.rev, old.rev);
    } catch (error) { issues.push(message(error)); }
    return deckViewSchema.parse({
      rev: one.rev, name: one.name, title: snapshot.deck?.title ?? one.name, size: snapshot.deck?.size ?? [1280, 720],
      theme: snapshot.theme, slides: snapshot.slides, notes, problems: issues, assets: snapshot.assets, canUndo,
    });
  }

  function publish(one: State, snapshot: Snapshot | null, problems: string[] = [], newFiles = false) {
    const view = snapshot && project(one, snapshot, problems);
    if (view === null && one.view === null) return;
    if (!newFiles && view && one.view && JSON.stringify(one.view) === JSON.stringify(view)) return;
    one.rev = nextRevision(one);
    if (view) view.rev = one.rev;
    one.view = view;
    for (const listener of one.listeners) listener(view);
  }

  function record(one: State, files: Files, group: string, maxGap = 3000) {
    return changeBook(one.book, historyFile, historySchema, emptyHistory, old => {
      const frames = [...old.frames], at = now(), last = frames.at(-1);
      if (group && last?.group === group && at - last.at <= maxGap) frames[frames.length - 1] = { ...last, at };
      else frames.push({ files, at, group });
      return { data: { rev: Math.max(old.rev + 1, bump(one)), frames: frames.slice(-100) }, result: old };
    });
  }

  function restoreHistory(one: State, previous: ReturnType<typeof history>) {
    changeBook(one.book, historyFile, historySchema, emptyHistory, () => ({ data: previous, result: null }));
  }

  function refresh(one: State, ownEdit = false): boolean {
    one.settled = false;
    let next: Snapshot | null;
    try { next = readDeck(one.dir, one.name); }
    catch (error) {
      const problem = message(error);
      if (one.snapshot) publish(one, { ...one.snapshot, theme: "", slides: [], assets: {}, problems: [problem] });
      else publish(one, null);
      return true;
    }
    const broken = new Set(next?.slides.filter(slide => slide.html === null).map(slide => slide.id));
    one.unsure = next && !next.deck ? () => true : slide => broken.has(slide);
    if (!next) { one.partial = undefined; publish(one, null); finishProtection(one); return false; }
    if (next.incomplete) {
      const problem = JSON.stringify([next.problems, next.slides.map(slide => slide.problems)]);
      const prior = one.partial;
      if (!prior || prior.problem !== problem || !sameFiles(prior.files, next.files)) one.partial = { files: next.files, problem, since: now() };
      if (now() - one.partial!.since < 1000) {
        if (one.snapshot) publish(one, one.snapshot);
        return false;
      }
    } else one.partial = undefined;

    const old = one.snapshot;
    const problems: string[] = [];
    const newFiles = !!old && !sameFiles(old.files, next.files);
    if (old && newFiles && !next.unreadable.size) {
      try { record(one, old.files, "external"); }
      catch (error) { problems.push(message(error)); }
    }

    // 복원은 외부 변경과 한 판이다. 경합하면 다음 폴링에서 최신 원문을 다시 본다.
    let repaired = false;
    for (const slide of next.slides) {
      const file = slide.id + ".html", raw = next.files[file];
      if (raw === undefined || slide.html === null) continue;
      const { html, released } = recover(raw, one.cells.filter(cell => cell.slide === slide.id && cell.steps.length));
      try {
        if (html !== raw && !putText(next.root, file, raw, html)) return false;
        repaired ||= html !== raw;
        for (const cell of released) cell.steps = [];
      } catch (error) { problems.push(message(error)); return false; }
    }
    if (repaired) {
      const checked = readDeck(one.dir, one.name);
      if (!checked) return false;
      next = checked;
    }
    // 읽을 수 없는 링크 등의 오류를 판 원본으로 삼지 않는다.
    if (!next.unreadable.size) one.snapshot = next;
    publish(one, next, problems, ownEdit || newFiles);
    finishProtection(one);
    one.settled = !next.unreadable.size && !problems.length;
    return true;
  }

  function finishProtection(one: State) {
    for (const cell of one.cells) if (!one.unsure(cell.slide)) cell.steps = cell.steps.filter(step => [...step.turns].some(token => !ended.has(token)));
  }

  function need(one: State) {
    refresh(one);
    const fresh = readDeck(one.dir, one.name);
    if (!fresh) throw new Error("슬라이드 폴더가 없습니다.");
    return fresh;
  }
  const answer = (one: State, error: string | null = null) => ({ rev: one.rev, error });
  function action<R extends object>(one: State, fallback: R, run: () => R) {
    try { return { ...run(), ...answer(one) }; }
    catch (error) { return { ...fallback, ...answer(one, message(error)) }; }
  }

  function edit(dir: string, name: string, slide: string, edits: Edit[], nudgeId?: string) {
    const one = state(dir, name);
    return action(one, {}, () => {
      for (let retry = 0; retry < 5; retry++) {
        const before = need(one), file = slide + ".html", raw = before.files[file];
        if (!before.deck?.slides.includes(slide) || raw === undefined || before.unreadable.size) throw new Error("쪽의 글을 읽을 수 없습니다.");
        if (one.snapshot && !sameFiles(before.files, one.snapshot.files)) continue;
        const html = editPage(raw, edits);
        if (html === raw) return {};
        const textOnly = edits.every(edit => edit.field === "text");
        const nudge = nudgeId && edits.every(step => !step.path.length && (step.field === "left" || step.field === "top") && step.after !== null);
        const group = nudge ? JSON.stringify(["nudge", slide, edits.map(step => step.el).sort(), nudgeId])
          : textOnly ? JSON.stringify([slide, edits.map(({ el, path }) => [el, path]).sort()]) : "";
        // 방향키 묶음의 시간은 화면의 키 입력으로 정한다. 저장 요청은 늦게 도착할 수 있다.
        const previous = record(one, before.files, group, nudge ? Infinity : undefined);
        try {
          if (!putText(before.root, file, raw, html)) { restoreHistory(one, previous); continue; }
        } catch (error) { restoreHistory(one, previous); throw error; }
        const active = new Set([...turns.values()].filter(turn => deckKey(turn.dir, "") === deckKey(one.dir, "")).map(turn => turn.token));
        remember(one.cells, slide, edits, raw, html, ++sequence, active);
        one.snapshot = { ...before, files: { ...before.files, [file]: html } };
        refresh(one, true);
        return {};
      }
      throw new Error(changed);
    });
  }

  function undo(dir: string, name: string, baseRev: number) {
    const one = state(dir, name);
    return action(one, { slide: null as string | null }, () => {
      const current = need(one), old = history(one), frame = old.frames.at(-1);
      if (baseRev !== one.rev || !one.snapshot || !sameFiles(current.files, one.snapshot.files) || current.unreadable.size) throw new Error(changed);
      if (!frame) throw new Error("되돌릴 판이 없습니다.");
      const files = [...new Set([...Object.keys(current.files), ...Object.keys(frame.files)])].filter(file => current.files[file] !== frame.files[file]);
      // 쪽과 theme을 먼저 쓰고 목록을 마지막에 바꾼다.
      files.sort((a, b) => Number(a === "deck.json") - Number(b === "deck.json") || a.localeCompare(b));
      const written: string[] = [];
      try {
        for (const file of files) {
          if (!putText(current.root, file, current.files[file], frame.files[file])) throw new Error(changed);
          written.push(file);
        }
        changeBook(one.book, historyFile, historySchema, emptyHistory, live => {
          if (JSON.stringify(live) !== JSON.stringify(old)) throw new Error(changed);
          return { data: { rev: bump(one), frames: old.frames.slice(0, -1).map((one, i) => i === old.frames.length - 2 ? { ...one, group: "" } : one) }, result: null };
        });
      } catch (error) {
        for (const file of written.reverse()) {
          try { putText(current.root, file, frame.files[file], current.files[file]); } catch { /* 이미 바뀐 파일은 그대로 둔다. */ }
        }
        throw error;
      }
      one.cells = []; one.snapshot = { ...current, files: frame.files };
      const restored = readDeck(one.dir, one.name);
      if (restored) {
        one.snapshot = restored; publish(one, restored, [], true);
      } else publish(one, null);
      const ids = (restored?.deck?.slides ?? []).filter(id => files.includes(id + ".html") || !current.deck?.slides.includes(id));
      return { slide: ids[0] ?? null };
    });
  }

  function note(dir: string, name: string, input: NoteInput) {
    const one = state(dir, name);
    return action(one, { note: null as Note | null }, () => {
      need(one);
      const note = writeNotes(one, old => {
        const prior = old.notes.find(note => note.id === input.id);
        if (input.id !== undefined && (prior?.state !== "kept" || one.sending.has(input.id))) throw new Error("모아 둔 메모만 고칠 수 있습니다.");
        const { id: _id, ...fields } = input;
        const next: Note = prior ? { ...prior, ...fields } : { ...fields, id: randomUUID(), no: old.next, at: new Date(now()).toISOString(), state: "kept" };
        return { data: { next: prior ? old.next : old.next + 1, notes: prior ? old.notes.map(note => note.id === prior.id ? next : note) : [...old.notes, next] }, result: next };
      });
      refresh(one);
      return { note };
    });
  }

  function drop(dir: string, name: string, id: string) {
    const one = state(dir, name);
    return action(one, {}, () => {
      writeNotes(one, old => {
        if (!old.notes.some(note => note.id === id && note.state === "kept") || one.sending.has(id)) throw new Error("모아 둔 메모만 지울 수 있습니다.");
        return { data: { ...old, notes: old.notes.filter(note => note.id !== id) }, result: null };
      });
      refresh(one); return {};
    });
  }

  function send(dir: string, name: string, ids: string[], deliver: Send) {
    const one = state(dir, name);
    const run = async () => {
      let selected: Note[] = [];
      try {
        const snap = need(one), wanted = new Set(ids);
        selected = loadNotes(one).notes.filter(note => note.state === "kept" && wanted.has(note.id));
        if (!selected.length) return answer(one);
        for (const note of selected) one.sending.add(note.id);
        const cutoff = sequence;
        const messageId = "ez-slide-" + createHash("sha256").update(JSON.stringify(selected.map(note => [note.id, note.text]).sort())).digest("hex").slice(0, 16);
        const body = selected.map(note => {
          const target = note.target;
          const raw = snap.files[note.slide + ".html"], page = raw && inspect(raw);
          const titleNode = page && [...page.elements.values()].find(node => /^h[12]$/.test(node.tagName));
          const title = titleNode && textOf(titleNode).trim().slice(0, 100) || note.slide;
          const heading = [note.no + ". " + (snap.deck?.title ?? name) + " / " + title + " (" + note.slide + ")", "메모 " + note.id];
          if (target) heading.push("data-el=" + target.el + (target.path.length ? " 안의 자리 " + target.path.join(".") : ""));
          else heading.push("요소가 없는 자리 " + note.spot.map(Math.round).join(", ") + "px");
          if (note.about.trim()) heading.push("\"" + note.about.trim() + "\"");
          return heading.join(" · ") + "\n" + note.text;
        }).join("\n\n") + "\n\n고친 뒤 메모마다 \x60ez_slide_done\x60을 부릅니다. 파일 " + snap.root;
        try { await deliver(body, messageId); }
        catch (error) { if (!/request_key_conflict/.test(message(error))) throw error; }
        const sentAt = new Date(now()).toISOString(), sent = new Set(selected.map(note => note.id));
        writeNotes(one, old => ({ data: { ...old, notes: old.notes.map(note => sent.has(note.id) && note.state === "kept" ? { ...note, state: "sent", sentAt } : note) }, result: null }));
        one.cells = releaseNotes(one.cells, selected, cutoff);
        refresh(one);
        return answer(one);
      } catch (error) { return answer(one, message(error)); }
      finally { for (const note of selected) one.sending.delete(note.id); }
    };
    const result = one.queue.then(run);
    one.queue = result;
    return result;
  }

  function done(dir: string, name: string, id: string, reply: string) {
    const one = state(dir, name), snap = need(one);
    const note = writeNotes(one, old => {
      const prior = old.notes.find(note => note.id === id);
      if (!prior) throw new Error("모르는 메모입니다. 열린 메모 id " + (old.notes.filter(note => note.state !== "done").map(note => note.id).join(", ") || "없음"));
      if (prior.state === "done") return { data: old, result: prior };
      const note: Note = { ...prior, state: "done", doneAt: new Date(now()).toISOString(), reply };
      return { data: { ...old, notes: old.notes.map(one => one.id === id ? note : one) }, result: note };
    });
    refresh(one);
    return { note, changes: changesOf(one.cells, snap.files).filter(cell => cell.changed), problems: problemsOf(project(one, snap)) };
  }

  function publishList(dir: string, agent: string, one: ListState, decks: DeckRow[]) {
    const list = owners.list(dir, agent, decks), serialized = JSON.stringify(list);
    if (serialized === one.previous) return;
    one.previous = serialized;
    for (const listener of one.listeners) listener(list);
  }
  function mark(dir: string, agents: readonly string[], name: string) {
    dir = workspace(dir);
    for (const agent of agents) owners.mark(dir, agent, name);
    updateLists(dir, agents);
  }
  function updateLists(dir: string, agents?: readonly string[]) {
    const subscriptions = lists.get(deckKey(dir, ""));
    if (!subscriptions) return;
    try {
      const decks = deckRows(dir);
      for (const [agent, one] of subscriptions) {
        if (!agents || agents.includes(agent)) publishList(dir, agent, one, decks);
      }
    } catch (error) { console.error("[슬라이드 목록]", message(error)); }
  }

  function poll() {
    for (const one of states.values()) if (one.listeners.size || one.cells.some(cell => cell.steps.length)) {
      try {
        const stamp = stampOf(one.dir, one.name, Object.keys(one.snapshot?.assets ?? {}), [noteFile, historyFile].map(file => path.join(one.book, file)));
        if (one.settled && one.polled === stamp) { finishProtection(one); continue; }
        refresh(one);
        one.polled = stamp;
      } catch (error) { console.error("[슬라이드]", message(error)); }
    }
    const liveTokens = new Set([...states.values()].flatMap(one => one.cells.flatMap(cell => cell.steps.flatMap(step => [...step.turns]))));
    for (const token of ended) if (!liveTokens.has(token)) ended.delete(token);
  }
  function pollLists() {
    for (const [key, subscriptions] of lists) {
      try {
        const dir: string = JSON.parse(key)[0], decks = deckRows(dir);
        for (const [agent, one] of subscriptions) publishList(dir, agent, one, decks);
      } catch (error) { console.error("[슬라이드 목록]", message(error)); }
    }
  }
  const timers = [setInterval(poll, 80), setInterval(pollLists, 1000)];
  timers.forEach(timer => timer.unref());

  return {
    edit, undo, note, drop, send, done, poll,
    close() { timers.forEach(timer => clearInterval(timer)); },
    list(dir: string) { return { decks: deckRows(workspace(dir)) }; },
    mark,
    owns(dir: string, agent: string, name: string) { return owners.has(workspace(dir), agent, name); },
    start(dir: string, name: string, deck: Deck, agents?: readonly [string, ...string[]]) {
      const one = state(dir, name), made = createDeck(one.dir, one.name, deck);
      if (agents && !made && !owners.has(one.dir, agents[0], one.name)) return { made, view: null };
      if (made && agents && owners.replace(one.dir, agents[0], one.name)) {
        one.snapshot = one.partial = undefined;
        one.cells = [];
      }
      if (made && agents) {
        for (const agent of agents) owners.mark(one.dir, agent, one.name);
        updateLists(one.dir);
      }
      // AI가 폴더를 치우고 다시 만들어도 메모와 되돌리기, 직접 고친 것은 남는다.
      refresh(one);
      return { made, view: one.view };
    },
    read(dir: string, name: string) {
      const one = state(dir, name), snapshot = need(one);
      const pages = snapshot.slides.map(slide => {
        const raw = snapshot.files[slide.id + ".html"], page = raw && inspect(raw);
        const elements = !page || page.html === null ? [] : [...page.elements].map(([id, node]) => ({ id, place: node.attrs.find(attr => attr.name === "style")?.value,
          order: node.attrs.find(attr => attr.name === orderAttribute)?.value, text: textOf(node).trim().slice(0, 200) }));
        return { id: slide.id, elements, problems: slide.problems };
      });
      const live = project(one, snapshot), problems = problemsOf(live);
      return { root: deckFolder(one.dir, name), view: live, pages, changes: changesOf(one.cells, snapshot.files).filter(cell => !cell.changed), problems };
    },
    watch(dir: string, name: string, listener: (view: DeckView | null) => void) {
      const one = state(dir, name); refresh(one);
      one.listeners.add(listener); listener(one.view);
      return () => { one.listeners.delete(listener); if (!one.listeners.size) one.historyCache = one.notesCache = undefined; };
    },
    watchList(dir: string, agent: string, listener: (list: List) => void) {
      dir = workspace(dir);
      const key = deckKey(dir, "");
      let subscriptions = lists.get(key);
      if (!subscriptions) { subscriptions = new Map(); lists.set(key, subscriptions); }
      let one = subscriptions.get(agent);
      if (!one) {
        one = { listeners: new Set(), previous: JSON.stringify(owners.list(dir, agent, deckRows(dir))) };
        subscriptions.set(agent, one);
      }
      one.listeners.add(listener);
      listener(JSON.parse(one.previous));
      return () => {
        one.listeners.delete(listener);
        if (!one.listeners.size && subscriptions.get(agent) === one) subscriptions.delete(agent);
        if (!subscriptions.size && lists.get(key) === subscriptions) lists.delete(key);
      };
    },
    watchingLists() { return lists.size; },
    begin(dir: string, id: string) {
      if (!turns.has(id)) turns.set(id, { dir: workspace(dir), token: ++sequence });
    },
    end(id: string) {
      const turn = turns.get(id);
      if (!turn) return;
      turns.delete(id); ended.add(turn.token); poll();
    },
  };
}

function problemsOf(view: DeckView | null) {
  return view ? [...view.problems, ...view.slides.flatMap(slide => slide.problems.map(problem => slide.id + " · " + problem))] : [];
}
export type Store = ReturnType<typeof openStore>;

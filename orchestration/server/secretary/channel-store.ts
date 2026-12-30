import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CHIEF_CHANNEL, channelChange, channelGuide, channelRow, channelVersion, type Channel, type ChannelChange, type ChannelVersion } from "../../shared/record";
import { dataHome, writeSafely } from "./folder";

const file = () => path.join(dataHome(), "ez-orchestration", "channels.json");
const initial = () => ({ id: CHIEF_CHANNEL, name: "총괄비서", guide: "", hidden: false, revision: 0, at: null, history: [] });
const fileSchema = z.strictObject({ format: z.literal(2), channels: z.array(channelRow.extend({ history: z.array(channelVersion) })).min(1) });
type ChannelFile = z.output<typeof fileSchema>;
type View = { channels: Channel[] } | { problem: string };
const problem = { problem: "채널 파일을 읽을 수 없습니다. 채널 파일을 확인해 주세요." };
const versionOf = ({ revision, at, name, guide }: ChannelVersion): ChannelVersion => ({ revision, at, name, guide });
let known: { path: string; hidden: Map<string, boolean> } | undefined;
function remember(fileData: ChannelFile) {
  known = { path: file(), hidden: new Map(fileData.channels.map(row => [row.id, row.hidden])) };
  return fileData;
}
export function knownChannelHidden(id: string) {
  return known?.path === file() ? known.hidden.get(id) : undefined;
}
const listOf = (file: ChannelFile) => ({ channels: file.channels.map(row => ({ id: row.id, hidden: row.hidden, ...versionOf(row) })) });

function checkGuide(id: string, guide: string) {
  if (!channelGuide.safeParse(guide).success) throw new Error("지침은 4,000자까지 넣을 수 있습니다.");
  if (!guide && id === CHIEF_CHANNEL) return;
  const [duty, route] = guide.split("\n");
  if (!duty?.trim() || /^\s*#/.test(duty) || !/^물을 것:\s*(?:없음[.!]?\s*|.+\s+아닌 것:\s*.+)$/.test(route ?? "")) {
    throw new Error("지침 첫 줄에는 맡는 일을, 다음 줄에는 ‘물을 것: … 아닌 것: …’ 또는 ‘물을 것: 없음’을 적어 주세요.");
  }
}

function read(): ChannelFile {
  let raw: string;
  try { raw = new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(file())); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return remember({ format: 2, channels: [initial()] });
    throw new Error(problem.problem);
  }
  try {
    const value = fileSchema.parse(JSON.parse(raw)), byId = new Map(value.channels.map(row => [row.id, row]));
    if (byId.get(CHIEF_CHANNEL)?.hidden !== false || byId.size !== value.channels.length) throw new Error("잘못된 채널 기록");
    for (const row of value.channels) {
      const versions = [...row.history, row], first = row.id === CHIEF_CHANNEL ? 0 : 1;
      for (const [index, version] of versions.entries()) {
        if (version.revision !== index + first || (version.revision === 0) !== (version.at === null)) throw new Error("잘못된 채널 기록");
        checkGuide(row.id, version.guide);
      }
    }
    return remember(value);
  } catch {
    throw new Error(problem.problem);
  }
}

export function readChannels(): View {
  try { return listOf(read()); }
  catch { return problem; }
}

export const channelAt = (view: View, id: string) => "channels" in view ? view.channels.find(row => row.id === id) : undefined;

export function readChannelHistory(channelId: string) {
  try {
    const row = read().channels.find(row => row.id === channelId);
    return row ? { channelId, current: versionOf(row), history: row.history } : { problem: "그 번호의 채널이 없습니다." };
  } catch { return problem; }
}

function checkBase(row: Channel, base: number | undefined) {
  if (base !== row.revision) throw new Error("채널의 판이 바뀌었습니다. 다시 읽고 저장해 주세요.");
}

export function channelContent(view: View, base: number | undefined, change: Extract<ChannelChange, { op: "create" | "edit" }>) {
  if ("problem" in view) throw new Error(view.problem);
  if (change.op === "create") {
    const guide = change.guide.replaceAll("\r\n", "\n");
    checkGuide("", guide);
    return { name: change.name, guide };
  }
  const row = channelAt(view, change.id);
  if (!row) throw new Error("그 번호의 채널이 없습니다.");
  checkBase(row, base);
  const guide = change.guide?.replaceAll("\r\n", "\n") ?? row.guide;
  checkGuide(row.id, guide);
  return { name: change.name ?? row.name, guide };
}

// 판 검사부터 교체까지 한 서버에서 다른 저장이 끼어들지 않는다.
export function saveChannels(base: number | undefined, input: ChannelChange, newId: string = randomUUID()) {
  const fileData = read(), change = channelChange.parse(input);
  const channels = fileData.channels;
  const persist = () => {
    writeSafely(file(), JSON.stringify(fileData, null, 2) + "\n");
    remember(fileData);
  };
  const resultFor = (row: Channel, changed?: string) => ({
    view: listOf(fileData), result: { channelId: row.id, revision: row.revision }, changed,
  });
  if (change.op === "create") {
    // 채널을 만든 뒤 카드 기록이 늦거나 실패해도 같은 제안은 한 번만 만든다.
    const existing = channels.find(row => row.id === newId);
    if (existing) return resultFor(existing);
    const content = channelContent({ channels }, base, change);
    const row = { id: newId, hidden: false, revision: 1, at: new Date().toISOString(), history: [], ...content };
    channels.push(row);
    persist();
    return resultFor(row);
  }
  if (change.op === "reorder") {
    const byId = new Map(channels.map(row => [row.id, row]));
    if (new Set(change.ids).size !== channels.length || change.ids.length !== channels.length || change.ids.some(id => !byId.has(id))) {
      throw new Error("숨긴 채널을 포함해 채널 번호를 하나씩 보내 주세요.");
    }
    fileData.channels = change.ids.map(id => byId.get(id)!);
    persist();
    return { view: listOf(fileData), result: { done: true as const }, changed: undefined };
  }
  const index = channels.findIndex(row => row.id === change.id);
  const row = channels[index];
  if (!row) throw new Error("그 번호의 채널이 없습니다.");
  if (change.op === "hide") {
    if (row.id === CHIEF_CHANNEL && change.hidden) throw new Error("총괄비서는 숨길 수 없습니다.");
    if (row.hidden !== change.hidden) {
      row.hidden = change.hidden;
      persist();
    }
    return resultFor(row);
  }
  if (change.op === "restore") checkBase(row, base);
  const content = change.op === "restore" ? row.history.find(version => version.revision === change.revision)
    : channelContent({ channels }, base, change);
  if (!content) throw new Error("그 채널의 지난 판이 없습니다.");
  const changed = content.name !== row.name || content.guide !== row.guide;
  if (!changed && change.op === "edit") return resultFor(row);
  row.history.push(versionOf(row));
  const next = { ...row, name: content.name, guide: content.guide, revision: row.revision + 1, at: new Date().toISOString() };
  channels[index] = next;
  persist();
  return resultFor(next, changed ? row.id : undefined);
}

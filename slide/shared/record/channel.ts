// 복사본. 원본은 plugins/record/channel.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 비서의 채널. 대화와 서버와 화면이 주고받는 것의 이름과 꼴은 여기에만 적는다.
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const GUIDE_MAX = 4000;
export const channelName = z.string().trim().min(1).max(80).regex(/^[^\r\n]+$/);
export const channelGuide = z.string().max(GUIDE_MAX);
const id = z.string().min(1);
const revision = z.number().int().nonnegative();
export const channelVersion = z.strictObject({ revision, at: z.iso.datetime().nullable(), name: channelName, guide: channelGuide });
export const channelRow = channelVersion.extend({ id, hidden: z.boolean() });
export type Channel = z.output<typeof channelRow>;
export type ChannelVersion = z.output<typeof channelVersion>;

const create = z.object({ op: z.literal("create"), name: channelName, guide: channelGuide });
const edit = z.object({ op: z.literal("edit"), id, name: channelName.optional(), guide: channelGuide.optional() });
export const channelChange = z.discriminatedUnion("op", [
  create, edit,
  z.object({ op: z.literal("hide"), id, hidden: z.boolean() }),
  z.object({ op: z.literal("reorder"), ids: z.array(id) }),
  z.object({ op: z.literal("restore"), id, revision }),
]);
export type ChannelChange = z.output<typeof channelChange>;

// 1부터 시작하는 줄 번호. before가 비어 있으면 그 줄 앞에 삽입한다.
export const lineChange = z.object({ line: z.number().int().min(1), before: z.array(z.string()), after: z.array(z.string()) });
export type LineChange = z.output<typeof lineChange>;
/** 제안의 줄 고침을 넣은 글. 카드와 서버가 같은 규칙을 쓴다. */
export function applyLines(guide: string, changes: LineChange[]): string {
  const lines = guide ? guide.split("\n") : [];
  let bound = lines.length + 1;
  for (const { line, before, after } of [...changes].sort((a, b) => b.line - a.line)) {
    const start = line - 1;
    if (start >= bound || start + before.length > Math.min(bound, lines.length) ||
        !before.every((text, i) => lines[start + i] === text) || after.some(text => /[\r\n]/.test(text))) {
      throw new Error("고칠 줄이 현재 지침과 맞지 않습니다. 지침을 다시 읽어 주세요.");
    }
    lines.splice(start, before.length, ...after);
    bound = start;
  }
  return lines.join("\n");
}

/** 두 판 사이에 없어진 줄과 생긴 줄. 이름을 고친 판이면 이름이 먼저다. */
export function changes(before: { name: string; guide: string }, after: { name: string; guide: string }) {
  const a = before.guide.split("\n"), b = after.guide.split("\n"), renamed = before.name !== after.name;
  return { gone: [...(renamed ? [before.name] : []), ...a.filter(line => line.trim() && !b.includes(line))], came: [...(renamed ? [after.name] : []), ...b.filter(line => line.trim() && !a.includes(line))] };
}

const proposalChange = z.discriminatedUnion("op", [create, z.object({ op: z.literal("edit"), id, lines: z.array(lineChange).min(1) })]);
export { proposalChange };
export const channelCard = z.object({
  id, base: revision.optional(), name: channelName, said: z.string(), chars: revision, change: proposalChange,
});
export type ChannelCard = z.output<typeof channelCard>;
export const CHANNEL_CARD_KIND = "ez-channel";
export const CHANNEL_CARD_KEY = "ez.channel.card";

const problem = z.object({ problem: z.string() });
const view = z.union([z.object({ channels: z.array(channelRow) }), problem]);
const result = z.union([z.object({ revision, channelId: id }), z.object({ done: z.literal(true) }), problem]);
export const listChannels = defineRpc({ name: "channels.list", input: z.object({}), output: view });
export const watchChannels = defineSubscription({ name: "channels.watch", input: z.object({}), event: view });
export const channelHistory = defineRpc({ name: "channels.history", input: z.object({ channelId: id }), output: z.union([
  z.object({ channelId: id, current: channelVersion, history: z.array(channelVersion) }), problem,
]) });
export const writeChannels = defineRpc({ name: "channels.write", input: z.object({ base: revision.optional(), change: channelChange }), output: result });
export const answerChannel = defineRpc({ name: "channels.answer", input: z.object({ agentId: id, cardId: id, choice: z.enum(["save", "cancel"]) }), output: z.union([result, z.object({ canceled: z.literal(true) })]) });

/** 채널에서 마지막에 말씀하신 대화를 연다. fresh면 새 대화. 열지 못하면 까닭이 온다. */
export const openSeat = defineRpc({ name: "secretary.open", input: z.object({ fresh: z.boolean(), channelId: z.string().optional() }), output: z.object({ id: z.string().optional(), problem: z.string().optional() }) });
const seatRow = z.object({ id: z.string(), name: z.string(), at: z.string(), consultation: z.literal(true).optional() });
export type SeatRow = z.output<typeof seatRow>;
/** 비서 대화들. 이름은 처음 하신 말씀이고, 최근 것이 위다. */
export const listSeats = defineRpc({ name: "secretary.list", input: z.object({ channelId: z.string().optional() }), output: z.object({ rows: z.array(seatRow) }) });

export const CONSULTATION_CARD = "ez-consultation";
export const consultationCard = z.object({ id, agentId: id, channelId: id, channelName: z.string(), title: z.string(), at: z.string() });
export type ConsultationCard = z.output<typeof consultationCard>;

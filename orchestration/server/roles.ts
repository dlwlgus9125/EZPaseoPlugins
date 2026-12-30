// 대화의 역할과 번호를 정하고, 그 역할의 글을 만든다.
import { createHash } from "node:crypto";
import { markedRole, roleName, ROLES, type Channel, type Guide, type Role } from "../shared/record";
import { edited, type LineEdits } from "../shared/role-edits";
import { plainText, roleTexts } from "../shared/roles.gen";

export const ID = "ez-orchestration";
const letters = "23456789abcdefghjkmnpqrstuvwxyz";
/** 업무 번호. r-1227-k3f9 */
export const newRun = (now = new Date()) => `r-${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("")}`;
export const sha = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

export interface Seat { role: Role; run: string; item: string }
/** 기록이 라벨보다 맞다. 역할이 없는 대화는 null. */
export function seatOf(labels: Record<string, string>, metadata: Record<string, unknown>, now?: Date): Seat | null {
  const role = (metadata["ez.role"] ?? labels["ez.role"]) as Role; if (!ROLES.includes(role)) return null;
  const work = metadata["ez.work"] as { item?: string } | undefined;
  return { role, run: (metadata["ez.run"] as string) ?? labels["ez.run"] ?? newRun(now), item: work?.item ?? labels["ez.item"] ?? "0" };
}
const made = new Map<string, string>();
/** seatOf와 같되, 새로 지은 업무 번호를 기억한다. 번호가 기록되기 전에 도구가 불려도 같은 번호를 쓴다. */
export function seatFor(id: string, labels: Record<string, string>, metadata: Record<string, unknown>): Seat | null {
  const seat = seatOf(labels, metadata); if (!seat || metadata["ez.run"] || labels["ez.run"]) return seat;
  const run = made.get(id) ?? seat.run; made.set(id, run); return { ...seat, run };
}
/** 프로필 지침의 첫 줄이 정한 역할. 만들 때 한 번만 읽는다. */
export const roleOfPrompt = markedRole;

/** 역할 글 끝에 번호를 붙인다. 번호를 지어내지 않게 하려는 것이다. 비서는 업무 번호가 없다. */
export function guideOf(seat: Seat, now = new Date(), edits: LineEdits = {}, channel?: Channel): Guide {
  const { text: origin, rev } = roleTexts[seat.role];
  let body = edited(origin, edits);
  if (seat.role === "secretary" && channel?.guide) {
    const common = origin.split("\n").filter((_line, i) => i !== 1)
      .map(line => line.startsWith("- 결론을 먼저 쓴다.") ? "- 확인하지 못한 것은 못 했다고 쓴다." : edited(line, edits)).join("\n");
    body = `${common}\n\n## ${channel.name} 지침\n${channel.guide}`;
  }
  const text = seat.role === "secretary" ? body : `${body}\n\n이 대화의 번호: ez.run=${seat.run}, ez.item=${seat.item}`;
  // 채널의 지침이 붙었으면 채널 관리에 보이는 그 판이다. 글이 같아도 판이 다르면 새로 보인다.
  const own = seat.role === "secretary" && channel?.guide ? channel : undefined;
  return { from: ID, id: seat.role, name: own?.name ?? roleName[seat.role], rev: own?.revision ?? rev, chars: text.length, sha: sha(own ? `${text}\n${own.revision}` : text), at: now.toISOString(), text };
}

export function plainGuide(now = new Date()): Guide {
  const { text, rev } = plainText;
  return { from: ID, id: "plain", name: "단계 기록", rev, chars: text.length, sha: sha(text), at: now.toISOString(), text };
}

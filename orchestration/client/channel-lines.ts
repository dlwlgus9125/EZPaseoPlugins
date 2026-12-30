// 채널 카드가 무엇을 보일지 정하는 곳. 그리지 않는다.
import { applyLines, type ChannelCard, type ChannelVersion } from "../shared/record";

/** 고치는 줄을 그 줄이 든 소제목끼리 모은다. 첫 소제목 위의 줄은 이름이 없다. */
export function groups(guide: string | undefined, lines: { line: number; before: string[]; after: string[] }[]) {
  const text = guide?.split("\n") ?? [], out: { head: string | null; gone: string[]; came: string[] }[] = [];
  for (const { line, before, after } of lines) {
    const head = text.slice(0, line - 1).findLast(one => one.startsWith("## ")) ?? null, last = out.at(-1);
    const to = last && last.head === head ? last : (out.push({ head, gone: [], came: [] }), out.at(-1)!);
    to.gone.push(...before); to.came.push(...after);
  }
  return out;
}
/** 새 제안에 덮인 카드의 답은 대화에 남지 않으므로 채널의 판에서 읽는다. */
export function savedBy(card: ChannelCard, versions: readonly ChannelVersion[] | null) {
  if (!versions) return false; if (card.change.op === "create") return true;
  const from = versions.find(one => one.revision === card.base), next = versions.find(one => one.revision === card.base! + 1);
  try { return !!from && !!next && next.guide === applyLines(from.guide, card.change.lines); } catch { return false; }
}

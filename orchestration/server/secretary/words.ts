import { z } from "zod";
import { directText } from "../consent";
import type { Paseo } from "../store";

type Ref = ReturnType<Paseo["agents"]["ref"]>;
export const checkpoint = z.object({ seq: z.number(), at: z.iso.datetime() });
export type WordBoundary = z.output<typeof checkpoint>;
const space = (text: string) => text.replace(/\s+/g, " ").trim();
const partialLength = 10;

// 부분 인용은 글자·숫자 열 자부터 받는다. 낱말 중간에서 시작하거나 끊은 글은 받지 않는다.
function anchorOf(said: string) {
  const exact = space(said);
  const left = /^[\p{L}\p{M}\p{N}]/u.test(exact) ? "(?<![\\p{L}\\p{M}\\p{N}])" : "";
  const right = /[\p{L}\p{M}\p{N}]$/u.test(exact) ? "(?![\\p{L}\\p{M}\\p{N}])" : "";
  const partial = (exact.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= partialLength
    ? new RegExp(left + exact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + right, "u")
    : undefined;
  return (text: string) => {
    const normalized = space(text);
    return exact === normalized || partial?.test(normalized);
  };
}

/** 최근 쪽부터 읽는다. 이어지지 않는 기록에서 경계를 짐작하지 않는다. */
export async function* backRows(ref: Ref) {
  let page = await ref.timeline.refetch({ direction: "tail", limit: 200, projection: "canonical" });
  while (page.entries.length && !page.staleCursor && !page.gap) {
    yield* page.entries.toReversed();
    if (!page.hasOlder || !page.startCursor) return;
    page = await ref.timeline.refetch({ direction: "before", cursor: page.startCursor, limit: 200, projection: "canonical" });
  }
}

/** 비서의 "받은 지침" 줄의 번호. 마지막 말씀마다 하나라, 다음 말씀 전에 지침을 또 고치면 Paseo가 같은 번호의 줄을 바꾼다. */
export async function guideCardId(ref: Ref) {
  for await (const { item, timestamp } of backRows(ref)) if (directText(item) !== undefined) return `guide-after-${timestamp}`;
  return "guide-first";
}

/** 인용으로 찾은 원문 전체부터, 또는 기록한 경계 뒤부터의 직접 말씀. */
export async function originalWords(ref: Ref, said: string | undefined, boundary?: WordBoundary, includeBoundary = false) {
  const words: { text: string; at: number }[] = [];
  const matches = said && !boundary ? anchorOf(said) : undefined;
  let newest: WordBoundary | undefined;
  for await (const row of backRows(ref)) {
    const text = directText(row.item), here = { seq: row.seqEnd, at: row.timestamp };
    if (boundary && here.seq === boundary.seq && here.at === boundary.at) {
      if (includeBoundary) {
        if (text === undefined) return;
        words.push({ text, at: Date.parse(row.timestamp) });
      }
      return { words: words.reverse(), after: newest ?? boundary, start: boundary };
    }
    if (text === undefined) continue;
    newest ??= here;
    words.push({ text, at: Date.parse(row.timestamp) });
    if (matches?.(text)) return { words: words.reverse(), after: newest, start: here };
  }
}

/** 받는 쪽만 읽는 글. Paseo는 첨부한 글을 모델에만 주고 대화에는 적지 않는다. */
export const unseen = (text?: string) => text ? { attachments: [{ type: "text" as const, mimeType: "text/plain" as const, text }] } : {};
export const otherWords = "같은 때에 다른 일에 관해 하신 말씀도 섞일 수 있습니다. 이 업무에 관한 말씀만 따르세요.";

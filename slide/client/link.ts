// 끊기면 다시 거는 구독. Paseo의 구독은 한 번 끊기면 연결이 돌아와도 저절로 이어지지 않는다.
import { useEffect, useState } from "react";
import { useSubscription } from "@getpaseo/plugin/client";
import type { DeckRow, DeckView } from "../shared/deck";
import { deckSubscription, decksSubscription } from "../shared/rpc";

/** 입력 스키마가 시도 번호를 버리고, 구독 훅은 번호가 바뀌면 다시 연결한다. */
function useRetry(status: string, attempt: number, retry: (next: number) => void) {
  const broken = status === "error" || status === "closed";
  useEffect(() => {
    if (!broken) return;
    const timer = setTimeout(() => retry(attempt + 1), 1600);
    return () => clearTimeout(timer);
  }, [broken, attempt]);
  return broken;
}

/** 그 대화의 슬라이드 목록. 끊겨 있으면 true를 돌려준다. */
export function useDecks(dir: string, agentId: string, receive: (list: { decks: DeckRow[]; last: string | null }) => void) {
  const [attempt, retry] = useState(0), input = { dir, agentId, attempt };
  return useRetry(useSubscription(decksSubscription, input, receive).status, attempt, retry);
}

/** 한 벌. attempt가 바뀐 뒤의 첫 판은 새로 이어진 것이다. */
export function useDeck(dir: string, name: string, agentId: string, receive: (view: DeckView | null, attempt: number) => void) {
  const [attempt, retry] = useState(0), input = { dir, name, agentId, attempt };
  return useRetry(useSubscription(deckSubscription, input, ({ view }) => receive(view, attempt)).status, attempt, retry);
}

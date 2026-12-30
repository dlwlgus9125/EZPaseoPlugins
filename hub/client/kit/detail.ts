// 복사본. 원본은 plugins/kit/detail.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// "자세히"를 옆 칸에 펼칠 자리. 카드가 그런 칸이 있는 화면 안에 놓이면 거기서 열리고, 아니면 카드 안에서 펼쳐진다.
// 플러그인마다 묶음이 따로라 컨텍스트를 앱에 하나만 둔다. 카드도 화면도 서로가 누구인지 모른다.
import { createContext, type Context } from "react";
type Open = (agentId: string, doc: string) => void;
const app = globalThis as unknown as Record<symbol, Context<Open | null> | undefined>, key = Symbol.for("ez.detail");
export const Detail = app[key] ??= createContext<Open | null>(null);
/** 지금 옆 칸에서 읽는 문서("대화 번호 문서 번호"). 그 문서의 카드는 한 줄로 접혀, 답하는 단추가 한 화면에 한 곳만 있다. */
const texts = globalThis as unknown as Record<symbol, Context<string | null> | undefined>, besideKey = Symbol.for("ez.detail.beside");
export const Beside = texts[besideKey] ??= createContext<string | null>(null);
/** 카드에서 만든 채널로 옮겨 가는 법. 채널을 보이는 화면 안에서만 있다. */
const moves = globalThis as unknown as Record<symbol, Context<((channelId: string) => void) | null> | undefined>, channelKey = Symbol.for("ez.detail.channel");
export const ToChannel = moves[channelKey] ??= createContext<((channelId: string) => void) | null>(null);

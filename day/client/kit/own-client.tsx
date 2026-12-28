// 복사본. 원본은 plugins/kit/own-client.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 화면을 다른 플러그인의 칸 안에 그릴 때, 부르는 것은 화면을 가진 쪽의 서버다. 앱의 useRpc와 useSubscription은 그려진 곳의 서버로 간다.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { PluginClientContext, useRpc as hostRpc, useSubscription as hostSubscription } from "@getpaseo/plugin/client";

const Own = createContext<PluginClientContext | null>(null);
export const OwnClient = Own.Provider;

export const useRpc = ((contract: Parameters<PluginClientContext["rpc"]>[0]) => {
  const client = useContext(Own)!;
  return useCallback((input: never) => client.rpc(contract, input), [client, contract]);
}) as typeof hostRpc;

/** 입력이 없는 구독만 쓴다. */
export const useSubscription = ((contract: Parameters<PluginClientContext["subscribe"]>[0], _input: object, onEvent: (event: unknown) => void) => {
  const client = useContext(Own)!, latest = useRef(onEvent), [state, setState] = useState<ReturnType<typeof hostSubscription>>({ status: "connecting" });
  latest.current = onEvent;
  useEffect(() => {
    let active = true; const put = (next: ReturnType<typeof hostSubscription>) => { if (active) setState(next); };
    const handle = client.subscribe(contract, {} as never, event => latest.current(event), { onClosed: ({ error }) => put(error ? { status: "error", error } : { status: "closed" }) });
    handle.ready.then(() => put({ status: "live" }), error => put({ status: "error", error: error instanceof Error ? error : new Error(String(error)) }));
    return () => { active = false; handle(); };
  }, [client, contract]);
  return state;
}) as typeof hostSubscription;

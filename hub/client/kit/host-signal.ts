// 복사본. 원본은 plugins/kit/host-signal.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { DeviceEventEmitter } from "react-native";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { hostRpc } from "./host-rpc";

type HostLookup = {
  read(): string | undefined;
  starting(): boolean;
  subscribe(update: () => void): () => void;
  close(): void;
};
export type InstallationHost = string | HostLookup;

export function installationHost(client: Pick<PluginClientContext, "rpc">): HostLookup {
  const listeners = new Set<() => void>();
  let host: string | undefined, starting = true, closed = false, retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 500;
  const publish = () => listeners.forEach(update => update());
  // A standalone entry can arrive before the bundle that replaces it.
  const startup = setTimeout(() => { starting = false; publish(); }, 1000);
  async function identify() {
    let id: string;
    try { id = await client.rpc(hostRpc, {}); }
    catch (error) {
      if (closed) return;
      if (delay === 500) console.warn("Installation host lookup failed", error);
      // Paseo rejects the in-flight request on disconnect or at its RPC deadline.
      retry = setTimeout(() => void identify(), delay);
      delay = Math.min(delay * 2, 4000);
      return;
    }
    if (closed) return;
    host = id;
    publish();
  }
  void identify();
  return {
    read: () => host,
    starting: () => starting,
    subscribe(update) { listeners.add(update); return () => { listeners.delete(update); }; },
    close() { closed = true; clearTimeout(startup); clearTimeout(retry); listeners.clear(); },
  };
}

export function hostSignal<Key, Answer>(name: string) {
  // Keep the wire format separate from releases that accepted unscoped answers.
  const ask = `ez:host:${name}:ask`, changed = `ez:host:${name}:changed`;
  type When = "after-startup" | "lookup";
  type Question = { key: Key; hostId: string; when?: When; answer?: Answer; pending?: Answer };
  return {
    read(key: Key, hostId: string, when?: When) {
      const question: Question = { key, hostId, when };
      DeviceEventEmitter.emit(ask, question);
      return question.answer ?? (when === "lookup" ? question.pending : undefined);
    },
    subscribe(update: () => void) {
      const listener = DeviceEventEmitter.addListener(changed, update);
      return () => listener.remove();
    },
    offer(owner: InstallationHost, answer: (key: Key) => Answer | undefined, pending?: (key: Key) => Answer | undefined) {
      const listener = DeviceEventEmitter.addListener(ask, (question: Question) => {
        const hostId = typeof owner === "string" ? owner : owner.read();
        if (question.hostId === hostId) {
          if (question.when === "after-startup" && typeof owner !== "string" && owner.starting()) return;
          question.answer ??= answer(question.key);
        } else if (hostId === undefined && question.when === "lookup") question.pending ??= pending?.(question.key);
      });
      const announce = () => DeviceEventEmitter.emit(changed);
      const unsubscribe = typeof owner === "string" ? undefined : owner.subscribe(announce);
      announce();
      return () => { unsubscribe?.(); listener.remove(); announce(); };
    },
  };
}

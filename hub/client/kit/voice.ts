// 복사본. 원본은 plugins/kit/voice.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 음성 입력을 맡은 곳이 내주는 부품을, 대화를 품은 화면이 받아 입력칸 위에 얹는다. 내주는 곳이 없으면 아무것도 없다.
import { type ComponentType, useSyncExternalStore } from "react";
import { DeviceEventEmitter } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";

export type VoiceSeatProps = { agentId: string; theme: PluginScreenProps["theme"]; compact: boolean; /** 지금 이 대화가 화면에 보이는가 */ active: boolean };
type Question = { seat?: ComponentType<VoiceSeatProps> };
const ask = "ez:voice:ask", changed = "ez:voice:changed";

const read = () => { const question: Question = {}; DeviceEventEmitter.emit(ask, question); return question.seat; };
const subscribe = (update: () => void) => { const listener = DeviceEventEmitter.addListener(changed, update); return () => listener.remove(); };
export const useVoiceSeat = () => useSyncExternalStore(subscribe, read);
export function offerVoiceSeat(seat: ComponentType<VoiceSeatProps>) {
  const listener = DeviceEventEmitter.addListener(ask, (question: Question) => { question.seat ??= seat; });
  DeviceEventEmitter.emit(changed);
  return () => { listener.remove(); DeviceEventEmitter.emit(changed); };
}

// 복사본. 원본은 plugins/kit/voice.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 음성 입력을 맡은 곳이 내주는 부품을, 대화를 품은 화면이 받아 입력칸 위에 얹는다. 내주는 곳이 없으면 아무것도 없다.
import { type ComponentType, useSyncExternalStore } from "react";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { hostSignal, type InstallationHost } from "./host-signal";

export type VoiceSeatProps = { agentId: string; theme: PluginScreenProps["theme"]; compact: boolean; /** 지금 이 대화가 화면에 보이는가 */ active: boolean };
const seats = hostSignal<null, ComponentType<VoiceSeatProps>>("voice");
export const useVoiceSeat = (hostId: string) => useSyncExternalStore(seats.subscribe, () => seats.read(null, hostId));
export const offerVoiceSeat = (seat: ComponentType<VoiceSeatProps>, host: InstallationHost) => seats.offer(host, () => seat);

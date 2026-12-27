// 복사본. 원본은 plugins/kit/back.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 안드로이드의 뒤로 가기. 앱은 워크스페이스로 갈 때 앞 화면을 치우고 가서, 거기서 뒤로 가면 나온 화면이 아니라 그 밑의 화면이 나온다.
// 그래서 나온 화면이 돌아올 자리를 걸어 두고(waitBack), 보이는 탭은 뒤로를 받으면 돌아갈 자리가 있는지 묻는다(goBack). 서로 누구인지는 모른다.
// 아이폰은 뒤로 가기를 알려 주지 않고, 웹에는 없다. 둘에서는 아무것도 하지 않는다.
import { useEffect, useRef } from "react";
import { BackHandler, DeviceEventEmitter, Platform } from "react-native";
import { useActionScope } from "@getpaseo/plugin/client";

const press = "hardwareBackPress", ask = "ez.back";
const android = () => Platform.OS === "android";

/** 이 화면이나 탭이 눈앞에 있는 동안의 뒤로 가기. true를 돌려주면 앱은 움직이지 않는다. 설정처럼 다른 화면이 덮고 있으면 받지 않는다. */
export function useBack(onBack: () => boolean) {
  const front = !!useActionScope("front"), latest = useRef(onBack); latest.current = onBack;
  useEffect(() => { if (!front || !android()) return; const on = BackHandler.addEventListener(press, () => latest.current()); return () => on.remove(); }, [front]);
}

/** 이 워크스페이스로 나온 화면이 있으면 그리로 돌아간다. 없으면 false. */
export function goBack(workspaceId: string): boolean { if (!android()) return false; const question = { workspaceId, done: false }; DeviceEventEmitter.emit(ask, question); return question.done; }

/** 돌아올 자리를 걸어 둔다. 눈앞의 탭이 물으면 workspaceId가 맞을 때, 아무도 받지 않으면 here()가 참일 때 go를 한 번 부른다. here()가 "left"면 자리를 떠난 것이라 푼다. 돌려주는 함수는 푸는 것이다. */
export function waitBack(workspaceId: string, here: () => boolean | "left", go: () => void): () => void {
  if (!android()) return () => {};
  const off = () => { key.remove(); asked.remove(); }, home = () => { off(); go(); return true; };
  const key = BackHandler.addEventListener(press, () => { const at = here(); if (at === "left") off(); return at === true && home(); });
  const asked = DeviceEventEmitter.addListener(ask, (question: { workspaceId: string; done: boolean }) => { if (!question.done && question.workspaceId === workspaceId) question.done = home(); });
  return off;
}

/** 지금의 뒤로 가기가 끝난 뒤 한 번 더 간다. */
export const backAgain = () => { if (android()) setTimeout(() => DeviceEventEmitter.emit(press), 0); };

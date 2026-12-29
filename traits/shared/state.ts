// 고른 것과 실제로 붙은 것을 견준다. 단추에 보이는 상태와 다시 열지의 판단이 여기서 나온다.
//   ez.traits       사용자가 고른 것이나 새 대화가 처음부터 켜고 시작한 것. 빈 목록이면 모두 끈 것이다. 맡긴 쪽이 라벨로 붙인 대화에는 없다
//   ez.traits.new   고르지 않고 만든 새 대화의 표. 만들며 열면 ez.traits로 바뀌고, 다시 열면 지운다
//   ez.traits.pick  이미 열린 대화에서 마지막으로 "적용"을 누른 때의 표. 서버가 그 대화를 찾는 데만 쓴다
//   ez.traits.on    여는 때 실제로 붙은 것 { names, about?, at, by? }. about은 names와 같은 차례의 설명이고 다른 화면이 읽는다. by는 라벨로 붙인 쪽의 이름. names가 비어 있으면 붙인 글을 받지 못하는 에이전트다
import { clean, namesOf } from "./rules";
import { starting, traits } from "./traits";

type Bag = Readonly<Record<string, unknown>>;
export interface On { names: string[]; about?: string[]; at: string; by?: string }
export const onOf = (meta: Bag) => meta["ez.traits.on"] as On | undefined;
/** 사용자가 고른 것이 라벨보다 맞다. */
export const picked = (meta: Bag, labels: Bag = {}) => clean(meta["ez.traits"] ?? labels["ez.traits"]);
/** 만들 때: 고르지 않은 새 대화에 표를 단다. */
export const unpicked = (meta: Bag) => meta["ez.traits"] == null;
/** 만들어 처음 열 때 라벨이 없는 새 대화는 기본을 켠다. */
export const starts = (meta: Bag, labels: Bag, reason: string) => reason === "create" && meta["ez.traits.new"] === true && unpicked(meta) && labels["ez.traits"] == null;
export const PARENT = "paseo.parent-agent-id";
/** 아직 만들지 않은 대화의 입력창에 보일 것 */
export const draftOf = (meta: Bag) => meta["ez.traits"] == null ? [...starting] : picked(meta);
/** 고른 것이 아직 붙지 않았다. */
export function pending(meta: Bag, labels?: Bag) {
  const names = namesOf(picked(meta, labels)), on = onOf(meta);
  return names.length && on && !on.names.length ? false : names.join() !== (on?.names ?? []).join();
}
export type State = { ids: string[]; /** 라벨로 붙인 쪽의 이름 */ by?: string; text: "" | "붙음" | "이 답변 뒤 붙음" | "적용 안 됨" | `${string} 붙임` };
/** 이미 열린 대화의 상태 */
export function stateOf(meta: Bag): State {
  const on = onOf(meta);
  if (on?.by && !meta["ez.traits"]) return { ids: traits.filter(one => on.names.includes(one.name)).map(one => one.id), by: on.by, text: `${on.by}${/[가-힣]$/.test(on.by) && (on.by.charCodeAt(on.by.length - 1) - 0xac00) % 28 === 0 ? "가" : "이"} 붙임` };
  const ids = picked(meta); return { ids, text: !ids.length ? "" : pending(meta) ? "이 답변 뒤 붙음" : on!.names.length ? "붙음" : "적용 안 됨" };
}

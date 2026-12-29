// 고를 수 있는 특성의 목록과 묶음. 글은 옆의 파일에 하나씩 있다. 특성을 더하면 파일을 만들고 여기에 한 줄 넣는다.
import goal from "./k-goal";
import simple from "./k-simple";
import surgical from "./k-surgical";
import think from "./k-think";
import judge from "./judge";
import narrow from "./narrow";
import widen from "./widen";

export interface Trait { id: string; name: string; /** 일을 맡기는 에이전트가 받는 목록 글에 들어간다. 고치면 listRev를 올린다 */ description: string; /** 화면에 보이는 설명 */ about: string; body: string }
/** 특성 글의 판. 특성 글을 고치면 올린다. */
export const rev = 1;
/** 목록 글의 판. 목록 글이나 목록에 들어가는 설명을 고치면 올린다. */
export const listRev = 2;
/** 여기 적힌 순서대로 보이고 붙는다. */
export const traits: Trait[] = [widen, narrow, judge, think, simple, surgical, goal];
/** 고르는 창의 "캐릭터" */
export const bundles = [
  { id: "default", name: "기본", ids: ["k-think", "k-simple", "k-surgical", "k-goal"] },
  { id: "implementation", name: "구현", ids: ["narrow", "k-think", "k-simple", "k-surgical", "k-goal"] },
  { id: "explore", name: "넓게 찾기", ids: ["widen", "k-think", "k-goal"] },
  { id: "review", name: "검토", ids: ["judge", "k-think", "k-goal"] },
];
/** 새 대화가 처음부터 켜고 시작하는 것. 비우면 고른 대화에만 붙는다 */
export const starting = bundles[0]!.ids;
/** 같이 고를 수 없는 짝 */
export const conflicts = [["widen", "narrow"], ["widen", "k-simple"], ["widen", "k-surgical"]];

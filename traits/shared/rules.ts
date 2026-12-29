// 고른 것을 다루는 규칙: 거르기, 이름 짓기, 붙일 글 만들기. 화면과 서버가 함께 쓴다.
import { bundles, conflicts, rev, traits } from "./traits";

/** 이 특성과 함께 고를 수 없는데 이미 골라 둔 것 */
export const against = (id: string, ids: readonly string[]) => conflicts.flatMap(([a, b]) => a === id && ids.includes(b!) ? [b!] : b === id && ids.includes(a!) ? [a!] : []);
/** 모르는 것과 겹친 것을 빼고, 같이 못 고르는 짝은 먼저 적힌 것만 남긴다. */
export function clean(value: unknown): string[] {
  const kept: string[] = [], given = typeof value === "string" ? value.split(",") : Array.isArray(value) ? value : [];
  for (const id of given.map(one => String(one).trim())) if (traits.some(one => one.id === id) && !kept.includes(id) && !against(id, kept).length) kept.push(id);
  return traits.filter(one => kept.includes(one.id)).map(one => one.id);
}
export const aboutOf = (ids: readonly string[]) => traits.filter(one => ids.includes(one.id)).map(one => one.about);
export const namesOf = (ids: readonly string[]) => traits.filter(one => ids.includes(one.id)).map(one => one.name);
export const bundleOf = (ids: readonly string[]) => bundles.find(one => one.ids.length === ids.length && one.ids.every(id => ids.includes(id)));
/** 단추에 보이는 이름. 묶음이면 묶음의 이름, 아니면 "간결성 외 1개" */
export const shortName = (ids: readonly string[]) => { const names = namesOf(ids); return bundleOf(ids)?.name ?? (names.length > 1 ? `${names[0]} 외 ${names.length - 1}개` : names[0] ?? ""); };

/** 대화에 붙는 글 */
export const textOf = (ids: readonly string[]) => ids.length ? `지침 모듈 v${rev}: ${ids.join(",")}\n\n${traits.filter(one => ids.includes(one.id)).map(one => one.body).join("\n\n")}` : "";
/** 일을 나눠 맡기는 대화가 받는 목록 글 */
export const listText = [
  '지침 모듈 목록 (맡길 때 create_agent의 labels "ez.traits"에 id를 쉼표로 이어 싣는다. 비서가 업무를 넘길 때는 ez_document handoff의 traits에 id 목록으로 싣는다. 둘 다 빼면 기본 넷이 붙고, 빈 값("" 또는 [])이면 아무것도 붙지 않는다)',
  ...traits.map(one => `- ${one.id} ${one.name}: ${one.description}`),
  `같이 못 고름: ${conflicts.map(pair => pair.join("↔")).join(", ")}`,
  `묶음: ${bundles.map(one => `${one.name}=${one.ids.join(",")}`).join("; ")}`,
  "일의 성격에 맞춰 붙인다. 조사·설계는 넓게 찾기, 구현은 구현, 검토는 검토다.",
].join("\n");

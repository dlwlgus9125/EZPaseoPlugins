// 화면에는 읽을 글만 보내고, 그만 챙긴 일은 장부에 남긴다.
import { dayOf, type CareRow } from "../../shared/rpc";
import { edit, onCare, readCare, updateCare, type Care, type Ledger, type Wait } from "./care";
import { waitText } from "./care-tool";

const withWhat = (label: string, wait: Wait) => wait.what ? `${label} · ${wait.what}` : label;
const timeOf = (wait: Wait) => { const time = Date.parse(wait.at ?? ""); return Number.isNaN(time) ? Infinity : time; };

function lineOf(item: Care, armed: Wait[]): string {
  const due = item.waits.find(wait => wait.state === "due" || wait.state === "read");
  if (due) return withWhat("곧 알림", due);
  const lost = item.waits.find(wait => wait.lost);
  if (lost) return withWhat("알리지 못함", lost);
  // 시각이 없는 파일 대기는 정한 시각 뒤에 두고, 시각이 같으면 장부 순서를 따른다.
  if (armed.length) return waitText(armed.reduce((first, wait) => timeOf(wait) < timeOf(first) ? wait : first));
  if (item.run) return "넘긴 업무 · 끝나거나 막히면 알림";
  return item.next || item.goal || dayOf(item.at);
}

export function careRows(ledger: Ledger | null): CareRow[] {
  return (ledger?.items ?? []).filter(item => item.state === "active").map(item => {
    const armed = item.waits.filter(wait => wait.state === "armed" && wait.kind !== "work"), detail: string[] = [];
    if (item.goal) detail.push(`목표 · ${item.goal}`);
    if (item.done.length) detail.push(`끝난 것으로 볼 조건 · ${item.done.join(" / ")}`);
    detail.push(...item.notes.slice(-4).map(note => `고치신 말씀 · ${note.text}`));
    if (item.next) detail.push(`다음에 할 일 · ${item.next}`);
    detail.push(...armed.map(wait => wait.why ? `${waitText(wait)} · ${wait.why}` : waitText(wait)));
    if (item.place) detail.push(`폴더 · ${item.place}`);
    return { id: item.id, title: item.title, line: lineOf(item, armed), detail };
  });
}

export function watchCareRows(push: (items: CareRow[]) => void): () => void {
  push(careRows(readCare()));
  return onCare(ledger => push(careRows(ledger)));
}

export function dropCareItem(id: string): { done: boolean } {
  // 없는 일을 그만둘 때 빈 장부를 새로 만들지 않는다.
  if (!readCare()) return { done: false };
  let done = false;
  updateCare(ledger => {
    if (!ledger.items.some(item => item.id === id && item.state === "active")) return ledger;
    done = true;
    return edit(ledger, id, item => ({ ...item, state: "dropped", at: new Date().toISOString() }));
  });
  return { done };
}

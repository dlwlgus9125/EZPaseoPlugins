// 지침을 줄마다 고치는 법. 그리지 않는다. 여러 줄을 적으면 줄마다 하나씩 넣는다.
const split = (text: string) => text.split("\n").map(line => line.trim()).filter(Boolean);
const bullet = (line: string | undefined) => line?.startsWith("- ") ? "- " : "";

/** 그 줄을 바꾼다. null이면 지운다. */
export function setLine(guide: string, at: number, text: string | null) {
  const lines = guide.split("\n"); lines.splice(at, 1, ...(text === null ? [] : split(text).map(line => bullet(lines[at]) + line)));
  return lines.join("\n");
}
/** 그 줄 뒤에 더한다. 소제목 아래의 줄에는 글머리표가 붙는다. */
export function addLines(guide: string, after: number, text: string) {
  const lines = guide ? guide.split("\n") : [], mark = lines.length ? "- " : "";
  lines.splice(after + 1, 0, ...split(text).map(line => mark + line));
  return lines.join("\n");
}
/** "+ 줄"이 오는 자리. 소제목 묶음마다 마지막 줄 다음이고, 소제목이 없으면 맨 끝이다. */
export function guideEnds(lines: readonly string[]) {
  const last = (before: number) => lines.findLastIndex((line, index) => index < before && !!line.trim()), heads = lines.flatMap((line, index) => line.startsWith("## ") ? [index] : []);
  return new Set([...heads.slice(1), lines.length].map(last).filter(index => index >= 0));
}

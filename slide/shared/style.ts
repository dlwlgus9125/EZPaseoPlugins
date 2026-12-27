// 인라인 style에 적힌 글을 그대로 읽는다. 브라우저의 element.style은 색을 rgb(...)로 바꿔 적어 파일과 견줄 수 없으므로, 화면과 서버가 모두 이것으로 style 속성의 글을 읽는다.
const names: Record<string, string> = { fontSize: "font-size" };

/** 따옴표와 괄호 안의 ; 와 : 는 나누는 글자가 아니다. */
function pieces(text: string) {
  const out: string[] = []; let from = 0, depth = 0, quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++; else if (c === ")") depth--;
    else if (c === ";" && depth <= 0) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from)); return out;
}

/** 적힌 값. 같은 것이 여러 번 적혔으면 마지막 것. 없으면 null. */
export function readStyle(style: string | null | undefined, field: string): string | null {
  const name = names[field] ?? field; let value: string | null = null;
  for (const piece of pieces(style ?? "")) { const cut = piece.indexOf(":"); if (cut > 0 && piece.slice(0, cut).trim().toLowerCase() === name) value = piece.slice(cut + 1).trim(); }
  return value;
}
/** px 숫자로 적힌 값. px이 아닌 단위면 null. */
export function readPx(style: string | null | undefined, field: string): number | null {
  const hit = /^(-?\d+(?:\.\d+)?)(px)?$/i.exec(readStyle(style, field) ?? ""); return hit && (hit[2] || Number(hit[1]) === 0) ? Number(hit[1]) : null;
}
/** 그 값만 바꾼 style 글. null이면 뺀다. 나머지 글자는 그대로 둔다. */
export function writeStyle(style: string | null | undefined, field: string, value: string | number | null): string {
  const name = names[field] ?? field, all = pieces(style ?? ""), mine = (piece: string) => { const cut = piece.indexOf(":"); return cut > 0 && piece.slice(0, cut).trim().toLowerCase() === name; };
  const last = all.findLastIndex(mine), text = typeof value === "number" ? `${Math.round(value * 100) / 100}px` : value;
  if (last < 0) { if (text === null) return style ?? ""; const old = (style ?? "").trimEnd(); return `${old}${!old || old.endsWith(";") ? "" : ";"}${old ? " " : ""}${name}:${text}`; }
  return all.flatMap((piece, i) => !mine(piece) ? [piece] : i === last && text !== null ? [`${/^\s*/.exec(piece)![0]}${name}:${text}`] : []).join(";");
}

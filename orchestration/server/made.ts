// 만들었다고 적은 파일이 실제로 있는지 본다. 없으면 두 번까지 돌려보내고, 그래도 없으면 "확인하지 못함"을 붙여 받는다. 끝없이 돌려보내면 보고가 사용자에게 닿지 않는다.
import fs from "node:fs"; import path from "node:path";

const HEAD = "만들었다고 적은 파일이 없음", BACK = 2;
export type Fails = readonly { at: string; why: string }[];
/** Git Bash가 쓰는 /c/... 꼴도 받는다. */
const real = (given: string, cwd: string) => path.resolve(cwd, process.platform === "win32" ? given.replace(/^\/([a-z])(?=\/|$)/i, "$1:/") : given);
/** 빈 폴더는 만든 것이 없는 것이고, 무언가 든 폴더는 그것이 이번에 만든 것인지 알 수 없다. */
const there = (file: string): "file" | "folder" | undefined => { try { return !fs.statSync(file).isDirectory() ? "file" : fs.readdirSync(file).length ? "folder" : undefined; } catch { return undefined; } };
/** 다른 PC의 경로(\\서버)는 열지 않는다. 보기만 해도 이 PC의 계정이 그쪽에 보내진다. 일하는 폴더 자체나 그 위는 늘 있으므로 확인한 것으로 치지 않는다. */
export function lookMade(made: readonly string[], cwd: string): { missing: string[]; unknown: string[] } {
  const missing: string[] = [], unknown: string[] = [];
  for (const one of made) { const file = real(one, cwd); if (/^[\\/]{2}/.test(file) || !path.relative(file, path.resolve(cwd)).startsWith("..") && !path.isAbsolute(path.relative(file, path.resolve(cwd)))) unknown.push(one); else { const what = there(file); if (!what) missing.push(one); else if (what === "folder") unknown.push(one); } }
  return { missing, unknown };
}
/** back이 있으면 돌려보낸다. fails에 더해 적을 것도 함께 준다. 없으면 받되, note가 있으면 그대로 붙여 적는다. */
export function judgeMade(made: readonly string[] | undefined, cwd: string, fails: Fails, at: string): { back?: string; fail?: { at: string; why: string }; note?: string } {
  if (!made?.length) return {}; const { missing, unknown } = lookMade(made, cwd);
  if (missing.length && fails.filter(one => one.why.startsWith(HEAD)).length < BACK) return { back: `${HEAD}: ${missing.join(", ")} (${cwd} 기준). 실제로 만든 뒤 다시 적거나, 만들지 못했으면 못 했다고 적습니다. 다른 곳에 만들었으면 전체 경로로 적고, 파일이 아닌 결과물은 made에 적지 않습니다`, fail: { at, why: `${HEAD}: ${missing.join(", ")}`.slice(0, 500) } };
  const left = [...missing, ...unknown]; return left.length ? { note: `확인하지 못함: ${left.join(", ")}` } : {};
}

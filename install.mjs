#!/usr/bin/env node
// EZ 플러그인 여섯을 한 번에 받는다. 다시 실행하면 새로 고친다. 뒤에 붙인 --host와 --home은 paseo에 그대로 넘긴다.
import { spawnSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";

const REPO = "dlwlgus9125/EZPaseoPlugins", SOURCE = `github:${REPO}`;
const PLUGINS = { orchestration: "ez-orchestration", graph: "ez-graph", hub: "ez-hub", traits: "ez-traits", day: "ez-day", slide: "ez-slide" }, ids = Object.values(PLUGINS);
const win = process.platform === "win32", extra = process.argv.slice(2);

/** Windows의 paseo는 .cmd라서 셸을 거쳐야 한다. */
const quote = text => /[^\w@:./\\=-]/.test(text) ? `"${text}"` : text;
const run = (cli, args) => win ? spawnSync([cli, ...args].map(quote).join(" "), { shell: true, encoding: "utf8", windowsHide: true }) : spawnSync(cli, args, { encoding: "utf8" });
const mac = "Applications/Paseo.app/Contents/Resources/bin/paseo";
/** 터미널의 paseo를 먼저 쓰고, 없으면 데스크톱 앱에 든 것을 쓴다. */
const places = [process.env.PASEO_CLI, "paseo", ...(win ? [path.join(process.env.LOCALAPPDATA ?? "", "Programs/Paseo/resources/bin/paseo.cmd")] : [`/${mac}`, path.join(os.homedir(), mac)])].filter(Boolean);
const cli = places.find(one => (one === "paseo" || fs.existsSync(one)) && run(one, ["--version"]).status === 0);
const stop = text => { console.error(text); process.exit(1); };
if (!cli) stop("paseo 명령을 찾지 못했습니다. Paseo를 먼저 설치해 주세요: https://paseo.sh\n설치한 곳이 다르면 PASEO_CLI에 paseo 명령의 경로를 적어 다시 실행합니다.");
for (const need of ["git", "npm"]) if (run(need, ["--version"]).status !== 0) stop(`${need} 명령이 필요합니다. 설치한 뒤 다시 실행해 주세요.`);

const paseo = (...args) => run(cli, ["plugin", ...args, ...extra]), said = out => [out.stderr, out.stdout, out.error?.message].filter(Boolean).join("\n").trim();
function list() {
  const out = paseo("ls", "--json"); if (out.status !== 0) stop(`Paseo에 연결하지 못했습니다. Paseo를 켠 뒤 다시 실행해 주세요.\n${said(out)}`);
  return Object.fromEntries(JSON.parse(out.stdout).map(row => [row.id, row]));
}
const ours = row => String(row.installation?.identity?.remote ?? "").toLowerCase().includes(REPO.toLowerCase());

const before = list(), kept = [], failed = [];
for (const [folder, id] of Object.entries(PLUGINS)) {
  const had = before[id]; if (had && !ours(had)) { kept.push(id); console.log(`그대로 둠    ${id}  다른 곳에서 설치한 것입니다: ${had.path}`); continue; }
  console.log(`${had ? "새로 고치는 중" : "받는 중"}  ${id}`); const out = had ? paseo("update", id, "--yes") : paseo("install", `${SOURCE}:${folder}`); if (out.status === 0) continue;
  if (/globally disabled/i.test(said(out))) stop("\nPaseo에서 플러그인이 꺼져 있습니다. 설정 → 플러그인에서 켠 뒤 다시 실행해 주세요.\n플러그인은 이 컴퓨터의 파일과 명령을 쓸 수 있는 코드입니다. 믿을 수 있는 것만 설치하세요.");
  failed.push(id); console.error(said(out));
}

/** 여럿이 차례로 켜지는 동안에는 아직 안 켜진 것도 까닭 없는 failed로 보인다. 1분까지 기다린다. */
const mine = ids.filter(id => !kept.includes(id)), settled = row => !row || row.error || ["running", "disabled"].includes(row.status); let after = list();
for (let i = 0; i < 30 && !mine.every(id => settled(after[id])); i++) { await new Promise(done => setTimeout(done, 2000)); after = list(); }
console.log(""); for (const id of ids) console.log(`${id.padEnd(18)}${after[id]?.status ?? "설치 안 됨"}${after[id]?.error ? `  ${after[id].error}` : ""}`);
if (mine.some(id => after[id]?.status === "disabled")) console.log("\ndisabled는 꺼져 있는 것입니다. Paseo의 설정 → 플러그인에서 켭니다.");
process.exit(failed.length || mine.some(id => !["running", "disabled"].includes(after[id]?.status)) ? 1 : 0);

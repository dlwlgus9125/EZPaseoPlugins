// Paseo의 예약 작업을 읽는다. 플러그인이 받는 paseo에는 예약이 없어 paseo 명령을 부른다. 만들고 고치는 것은 Paseo의 화면에서 한다.
import path from "node:path";
import { execCommand } from "@getpaseo/plugin/server";
import type { Schedule } from "../shared/rpc";

const paseo = async (...args: string[]) => JSON.parse((await execCommand(process.env.PASEO_CLI ?? "paseo", ["schedule", ...args, "--json"], { timeout: 30_000 })).stdout);
/** 어느 폴더에서 도는지는 목록에 없어 하나씩 읽고 기억해 둔다. */
const projects = new Map<string, string | undefined>();
async function projectOf(id: string) {
  if (!projects.has(id)) projects.set(id, await paseo("inspect", id).then(one => one.target?.config?.cwd ? path.basename(one.target.config.cwd) : undefined));
  return projects.get(id);
}
export async function readSchedules(): Promise<Schedule[]> {
  const rows: { id: string; name: string | null; status: string; nextRunAt: string | null }[] = await paseo("ls"), out: Schedule[] = [];
  for (const row of rows) if (row.status === "active" && row.nextRunAt) { const project = await projectOf(row.id); out.push({ id: row.id, text: row.name ?? "예약 작업", at: row.nextRunAt, ...(project ? { project } : {}) }); }
  return out;
}

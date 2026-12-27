// 자료가 놓이는 자리.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
export const dataHome = () => path.join(process.env.PASEO_HOME || path.join(os.homedir(), ".paseo"), "plugin-data");
/** 비서 대화와, 폴더를 정하지 않고 넘긴 업무가 열리는 곳 */
export const secretaryFolder = () => path.join(dataHome(), "ez-secretary");
export const memoryFile = () => path.join(dataHome(), "ez-orchestration", "memory.json");

/** 임시 파일에 다 쓴 뒤 이름을 바꾼다. 쓰다 끊겨도 앞의 파일이 남는다. 윈도우에서는 검사 프로그램이 잠깐 잡고 있을 수 있어 몇 번 더 해 본다. */
export function writeSafely(file: string, text: string) {
  const temp = `${file}.${process.pid}.tmp`; fs.mkdirSync(path.dirname(file), { recursive: true });
  const handle = fs.openSync(temp, "w"); try { fs.writeFileSync(handle, text); fs.fsyncSync(handle); } finally { fs.closeSync(handle); }
  for (let left = 5; ; left--) try { return fs.renameSync(temp, file); } catch (error) { if (!left) throw error; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60); }
}

// 앱도 대화도 없이 Paseo만 켜졌을 때 스스로 붙는다. 훅과 RPC는 누가 불러야 paseo를 주므로, 그때까지 기다리면 정한 시각을 놓친다.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { createPaseoClient } from "@getpaseo/client";
import type { Paseo } from "./store";

/** 이 플러그인이 도는 Paseo의 주소. 그 홈의 설정에 적힌 것만 쓰고, 없으면 짐작하지 않는다. 다른 Paseo에 붙으면 안 된다. */
export function address(home = process.env.PASEO_HOME || path.join(os.homedir(), ".paseo")): string | null {
  try { const listen = JSON.parse(fs.readFileSync(path.join(home, "config.json"), "utf8")).daemon?.listen, hit = /^(127\.0\.0\.1|0\.0\.0\.0|localhost):(\d+)$/.exec(String(listen ?? "")); return hit ? `ws://127.0.0.1:${hit[2]}/ws` : null; } catch { return null; }
}

/** start는 한 번만 불린다. 스스로 붙으면 그 연결로, 끝내 못 붙으면 훅이나 화면이 건네는 것(offer)으로. 끊기면 연결이 스스로 다시 붙는다. */
export function awake(start: (paseo: Paseo) => void): { offer(paseo: Paseo): void; close(): void } {
  let begun = false, closed = false, failed = false, given: Paseo | null = null, client: ReturnType<typeof createPaseoClient> | null = null;
  const begin = (paseo: Paseo) => { if (begun || closed) return; begun = true; start(paseo); };
  void (async () => {
    const url = address();
    // 켜지는 동안에는 아직 받아 주지 않을 수 있어 1분쯤 다시 해 본다.
    for (let left = url ? 40 : 0; left && !closed && !begun; left--) {
      const one = createPaseoClient({ url: url!, suppressSendErrors: true });
      try { await one.connect(); if (closed) return void one.close().catch(() => {}); client = one; return begin(one); } catch { await one.close().catch(() => {}); await new Promise(done => setTimeout(done, 1500)); }
    }
    failed = true; if (given) begin(given); else if (!closed) console.error("[스스로 붙기] 화면이나 대화가 열릴 때까지 기다립니다");
  })();
  return { offer(paseo) { given = paseo; if (failed) begin(paseo); }, close() { closed = true; void client?.close().catch(() => {}); } };
}

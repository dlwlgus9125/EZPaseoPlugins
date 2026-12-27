// 한 대화의 타임라인. 노드 상세를 열 때만 읽고, 열려 있는 동안 새로 온 줄을 이어 읽는다.
import { usePaseo } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { stepOf, type Step } from "../shared/steps";

export interface Timeline { steps: Step[]; labels: Record<string, string>; ready: boolean; failed: string | null }

const PAGE = 200;
export function useTimeline(agentId?: string): Timeline {
  const paseo = usePaseo(), [value, setValue] = useState<Timeline>({ steps: [], labels: {}, ready: false, failed: null });
  useEffect(() => {
    if (!agentId) return; let alive = true, epoch = "", timer: ReturnType<typeof setTimeout> | undefined, busy = false, again = false; const ref = paseo.agents.ref(agentId), rows = new Map<number, Step | null>();
    const show = (ready: boolean) => alive && setValue({ steps: [...rows.values()].filter(step => step !== null).sort((a, b) => a.seq - b.seq), labels: { ...ref.current()?.labels }, ready, failed: null });
    // 끝에서부터 아는 줄이 나올 때까지 거슬러 읽는다. 처음에는 첫 메시지까지다.
    async function read() {
      if (busy) { again = true; return; } busy = true;
      try {
        let cursor: any, first = !rows.size;
        for (;;) {
          const page = await ref.timeline.refetch(cursor ? { direction: "before", cursor, limit: PAGE } : { direction: "tail", limit: PAGE }); if (!alive) return; if (page.error) throw new Error(page.error);
          if (page.epoch !== epoch) { rows.clear(); epoch = page.epoch; first = true; }
          const known = page.entries.some(row => rows.has(row.seqStart)); for (const row of page.entries) rows.set(row.seqStart, stepOf(row));
          const more = page.hasOlder && page.startCursor && (first || !known); show(!more); if (!more) break; cursor = page.startCursor;
        }
      } catch (error) { if (alive) setValue(before => ({ ...before, ready: true, failed: String((error as Error)?.message ?? error) })); }
      finally { busy = false; if (again) { again = false; void read(); } }
    }
    const off = ref.timeline.subscribe(({ event }) => { if (event.type === "rewind") rows.clear(); clearTimeout(timer); timer = setTimeout(() => void read(), 600); });
    void read(); return () => { alive = false; clearTimeout(timer); void off(); };
  }, [paseo, agentId]);
  return value;
}

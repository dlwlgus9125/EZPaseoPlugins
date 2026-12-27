// 설정 화면에서 고친 역할 글. 고친 줄만 저장한다(Paseo의 플러그인 설정, 호스트마다 하나).
import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** 원래 줄 → 고친 줄. 줄 번호로 두면 기본 글이 바뀔 때 엉뚱한 줄에 붙는다. 원래 줄이 없어지면 고친 것도 쓰이지 않는다. */
const lines = z.record(z.string(), z.string()).default({});
export const roleEdits = defineSettings({ id: "roles", scope: "host", version: 1, schema: z.object({ secretary: lines, command: lines, lead: lines, worker: lines }) });
export type LineEdits = z.output<typeof lines>;
export const edited = (text: string, edits: LineEdits) => text.split("\n").map(line => Object.hasOwn(edits, line) ? edits[line]! : line).join("\n");

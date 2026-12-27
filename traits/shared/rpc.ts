import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
/** 이미 열린 대화에서 고른 뒤에 부른다. 입력창은 자기 대화의 번호를 모르므로, 누를 때마다 새로 지어 대화에 함께 적은 표(ez.traits.pick)로 서버가 그 대화 하나를 찾아 다시 연다. */
export const applyRpc = defineRpc({ name: "apply", input: z.object({ pick: z.string().min(1) }), output: z.object({}) });

import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
/** 비서 대화의 폴더를 만들고 그 자리를 알려 준다. 폴더는 데몬이 있는 PC에만 만들 수 있다. */
export const secretaryHomeRpc = defineRpc({ name: "secretary-home", input: z.object({}), output: z.object({ cwd: z.string() }) });

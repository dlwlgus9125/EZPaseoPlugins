// 복사본. 원본은 plugins/kit/host-rpc.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const hostRpc = defineRpc({ name: "installation-host", input: z.object({}), output: z.string().min(1) });

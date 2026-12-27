// 복사본. 원본은 plugins/kit/host-exports.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import * as Native from "react-native";
import * as Paseo from "@getpaseo/plugin/client";
import * as UI from "@getpaseo/plugin/client/ui";

// Hermes can resolve every getter on the bundled namespace to the last
// export. Check only the keys here. Call sites use named imports for values.
export const hasNativeExport = (key: keyof typeof Native) => key in Native;
export const hasPaseoExport = (key: keyof typeof Paseo) => key in Paseo;
export const hasPaseoUIExport = (key: keyof typeof UI) => key in UI;

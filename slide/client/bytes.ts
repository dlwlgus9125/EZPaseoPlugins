import type { PageInput } from "./page";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const chunkSize = 999_999;

function encode(bytes: Uint8Array) {
  const blocks: string[] = [];
  let block = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i]!, second = bytes[i + 1] ?? 0, third = bytes[i + 2] ?? 0;
    block += alphabet[first >> 2] + alphabet[((first & 3) << 4) | (second >> 4)]
      + (i + 1 < bytes.length ? alphabet[((second & 15) << 2) | (third >> 6)] : "=")
      + (i + 2 < bytes.length ? alphabet[third & 63] : "=");
    if (block.length >= 8192) { blocks.push(block); block = ""; }
  }
  blocks.push(block);
  return blocks.join("");
}

export function sendBytes(send: (message: PageInput) => void, key: string, bytes: Uint8Array, mime: string) {
  for (let start = 0; start < bytes.length; start += chunkSize) {
    const end = Math.min(start + chunkSize, bytes.length);
    send({ type: "chunk", key, data: encode(bytes.subarray(start, end)), mime, first: start === 0, last: end === bytes.length });
  }
}

export function imageMime(path: string) {
  const ext = path.split(".").pop()?.toLowerCase();
  return "image/" + (ext === "jpg" ? "jpeg" : ext ?? "png");
}

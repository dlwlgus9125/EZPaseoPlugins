import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { parseFragment } from "parse5";
import { baseCss, FONT } from "../shared/base";
import { orderAttribute, readOrder, stackOrder } from "../shared/order";
import type { DeckView } from "../shared/deck";
import { assetFile } from "./files";
import { attr, children } from "./html";
import { fontBase64 } from "./font.gen";

export const fontBytes = () => Buffer.from(fontBase64, "base64");
function browser() {
  const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter((one): one is string => !!one);
  const paths = process.platform === "win32" ? [
    ...["Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"].flatMap(name => roots.map(root => path.join(root, name))),
  ] : ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"];
  const executable = paths.find(existsSync);
  if (!executable) throw new Error("PNG를 찍을 Edge 또는 Chrome을 찾을 수 없습니다.");
  return executable;
}

async function document(view: DeckView, slide: string, folder: string) {
  const page = view.slides.find(one => one.id === slide);
  if (!page?.html) throw new Error(page?.problems.join("\n") || "없는 쪽입니다.");
  let html = page.html;
  const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
  const nodes = children(fragment), root = nodes[0], images: { from: number; to: number; value: string }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    nodes.push(...children(node));
    const relative = attr(node, "data-asset"), loc = node.sourceCodeLocation?.attrs?.["data-asset"];
    if (!relative || node.tagName !== "img" || !loc || !view.assets[relative]) continue;
    const file = assetFile(folder, relative), data = await fs.readFile(file);
    const mime = path.extname(relative).slice(1).toLowerCase().replace(/^jpg$/, "jpeg");
    images.push({ from: loc.startOffset, to: loc.endOffset, value: 'src="data:image/' + mime + ";base64," + data.toString("base64") + '"' });
  }
  const [width, height] = view.size;
  const tag = root.sourceCodeLocation!.startTag!, style = root.sourceCodeLocation!.attrs?.style;
  const size = "width:" + width + "px;height:" + height + "px;";
  if (style) {
    const prior = (attr(root, "style") ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    images.push({ from: style.startOffset, to: style.endOffset, value: 'style="' + prior + ";" + size + '"' });
  } else images.push({ from: tag.endOffset - 1, to: tag.endOffset - 1, value: ' style="' + size + '"' });
  for (const { from, to, value } of images.sort((a, b) => b.from - a.from)) html = html.slice(0, from) + value + html.slice(to);

  const csp = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
  const inner = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + csp + '">' +
    "<style>@font-face{font-family:" + FONT + ";src:url(data:font/woff2;base64," + fontBase64 + ") format('woff2');font-weight:45 920;font-display:block}" +
    "html,body{margin:0;overflow:hidden}body>div{display:block;isolation:isolate;width:" + width + "px;height:" + height + "px}</style>" +
    '<div><template shadowrootmode="open"><style>' + baseCss + "\n" + view.theme + "\n</style>" + html + "</template></div>";
  return inner;
}

// 여러 쪽을 한꺼번에 읽어도 브라우저는 하나씩 띄운다.
let turn: Promise<unknown> = Promise.resolve();
export function capture(...input: Parameters<typeof shoot>) {
  const mine = turn.then(() => shoot(...input));
  turn = mine.catch(() => {});
  return mine;
}

type Reply = { id?: number; method?: string; result?: Record<string, unknown>; error?: { message: string } };
/** 브라우저를 파이프로 부린다. 열린 포트가 없고, 글꼴이 다 읽힌 것을 확인한 뒤에 찍을 수 있다(명령줄의 --screenshot은 글자 없이 찍힐 때가 있다). */
async function photograph(program: string, profile: string, page: string, [width, height]: readonly number[], signal?: AbortSignal) {
  const child = spawn(program, ["--headless=new", "--remote-debugging-pipe", "--disable-gpu", "--disable-extensions", "--disable-background-networking",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--user-data-dir=" + profile, "about:blank"],
    { windowsHide: true, stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const into = child.stdio[3] as Writable, from = child.stdio[4] as Readable;
  const waiting = new Map<number, { resolve(value: Record<string, unknown>): void; reject(error: Error): void }>();
  let last = 0, rest = Buffer.alloc(0), loaded = () => {}, stop = (_error: Error) => {};
  const failed = new Promise<never>((_resolve, reject) => { stop = reject; });
  failed.catch(() => {});
  const ended = new Promise<void>(done => { child.once("exit", () => done()); child.once("error", () => done()); });
  child.once("error", error => stop(error));
  child.once("exit", () => stop(new Error("브라우저가 PNG를 찍기 전에 닫혔습니다.")));
  into.on("error", () => {}); from.on("error", () => {});
  from.on("data", (chunk: Buffer) => {
    rest = Buffer.concat([rest, chunk]);
    for (let end = rest.indexOf(0); end >= 0; end = rest.indexOf(0)) {
      const reply = JSON.parse(rest.subarray(0, end).toString("utf8")) as Reply;
      rest = rest.subarray(end + 1);
      if (reply.method === "Page.loadEventFired") loaded();
      const one = reply.id === undefined ? undefined : waiting.get(reply.id);
      if (one) { waiting.delete(reply.id!); if (reply.error) one.reject(new Error(reply.error.message)); else one.resolve(reply.result ?? {}); }
    }
  });
  const call = (method: string, params: object = {}, sessionId?: string) => Promise.race([failed, new Promise<Record<string, unknown>>((resolve, reject) => {
    const id = ++last;
    waiting.set(id, { resolve, reject });
    into.write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  })]);
  const timer = setTimeout(() => stop(new Error("PNG를 10초 안에 찍지 못했습니다.")), 10_000), abort = () => stop(new Error("PNG 찍기를 멈췄습니다."));
  signal?.addEventListener("abort", abort);
  try {
    if (signal?.aborted) abort();
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true }) as { sessionId: string };
    await call("Page.enable", {}, sessionId);
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    const load = new Promise<void>(done => { loaded = done; });
    await call("Page.navigate", { url: page }, sessionId);
    await Promise.race([failed, load]);
    const order = await call("Runtime.evaluate", {
      expression: `(${stackOrder})(document.body.firstElementChild.shadowRoot.querySelector('section[data-slide]'), ${JSON.stringify(orderAttribute)}, (${readOrder}))`,
    }, sessionId);
    if (order.exceptionDetails) throw new Error("PNG의 요소 순서를 읽지 못했습니다.");
    const { result } = await call("Runtime.evaluate", { awaitPromise: true, returnByValue: true,
      expression: "Promise.all([...document.fonts].map(one => one.load())).then(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done([...document.fonts].every(one => one.status === 'loaded'))))))" }, sessionId) as { result?: { value?: unknown } };
    if (result?.value !== true) throw new Error("글꼴을 읽지 못해 PNG를 찍지 않았습니다.");
    const { data } = await call("Page.captureScreenshot", { format: "png" }, sessionId);
    return Buffer.from(String(data), "base64");
  } finally {
    clearTimeout(timer); signal?.removeEventListener("abort", abort);
    void call("Browser.close").catch(() => {});
    const force = setTimeout(() => child.kill(), 2000);
    await ended; clearTimeout(force);
  }
}

async function shoot(view: DeckView, slide: string, folder: string, output: string, signal?: AbortSignal) {
  const program = browser(), html = await document(view, slide, folder);
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "ez-slide-"));
  const input = path.join(temp, "page.html");
  const [width, height] = view.size;
  try {
    await fs.writeFile(input, html);
    const png = await photograph(program, path.join(temp, "profile"), pathToFileURL(input).href, view.size, signal);
    if (png.length < 24 || png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
      throw new Error("PNG 크기가 " + width + "×" + height + "와 다릅니다 (" +
        (png.length < 24 ? "읽을 수 없는 PNG" : png.readUInt32BE(16) + "×" + png.readUInt32BE(20)) + ").");
    }
    await fs.mkdir(output, { recursive: true });
    const result = path.join(output, slide + ".png"), next = path.join(output, path.basename(temp) + ".next");
    try { await fs.writeFile(next, png); await fs.rename(next, result); }
    finally { await fs.rm(next, { force: true }); }
    return result;
  } finally { await fs.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); }
}

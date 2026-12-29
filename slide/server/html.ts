import { parseFragment, serialize, type DefaultTreeAdapterTypes as Tree } from "parse5";
import { orderValue, type Edit, type Target } from "../shared/deck";
import { orderAttribute } from "../shared/order";
import { readPx, readStyle } from "../shared/style";

const tags = new Set(("section div span h1 h2 h3 h4 h5 h6 p img strong b em i small s u sub sup br hr " +
  "ul ol li dl dt dd figure figcaption blockquote code pre table caption colgroup col thead tbody tfoot tr th td " +
  "header footer main article aside nav time mark abbr button a svg g defs path rect circle ellipse line polyline polygon " +
  "text tspan title desc linearGradient radialGradient stop clipPath mask marker style").split(" "));
const attrs = new Set(("class id style role lang dir alt width height src colspan rowspan scope " +
  "viewBox xmlns x y x1 x2 y1 y2 cx cy r rx ry d points transform fill fill-opacity fill-rule stroke stroke-width " +
  "stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray opacity vector-effect text-anchor dominant-baseline " +
  "font-size font-weight font-family letter-spacing preserveAspectRatio offset stop-color stop-opacity gradientUnits " +
  "gradientTransform fx fy dx dy clip-path mask marker-start marker-mid marker-end markerWidth markerHeight markerUnits refX refY orient").split(" "));
const voidTags = new Set(["img", "br", "hr", "col"]);
const geometry = ["left", "top", "width", "height"] as const;
export const localImage = /^assets\/(?:[\w-]+\/)*[\w.-]+\.(?:png|webp|jpe?g|gif|avif)$/i;
export const attr = (node: Tree.Element, name: string) => node.attrs.find(one => one.name === name)?.value;
export const children = (node: Tree.ParentNode) => node.childNodes.filter((child): child is Tree.Element => "tagName" in child);
export const textOf = (node: Tree.Node): string => "value" in node ? node.value : "childNodes" in node ? node.childNodes.map(textOf).join("") : "";
const comments = /\/\*[\s\S]*?\*\//g;

// 따옴표 안의 /* */로 가릴 수 있으므로 주석을 뺀 글과 원문을 모두 본다.
function safeCss(css: string, theme = false) {
  return !/[\\]/.test(css) && !/<\/style/i.test(css) && [css, css.replace(comments, "")].every(text =>
    !/(?:url|image-set|image|src|expression)\s*\(/i.test(text) &&
    !/@/.test(theme ? text.replace(/@(?:media|supports|keyframes)(?=[\s(])/gi, "") : text));
}

export function themeView(raw: string) {
  if (!safeCss(raw, true)) throw new Error("theme.css에 허용하지 않는 CSS가 있습니다.");
  return raw.replace(/\/\*[\s\S]*?\*\/|"[^"]*"|'[^']*'|:root(?![\w-])/gi, part => part.toLowerCase() === ":root" ? ":host" : part);
}

type Span = { start: number; end: number; value: string };
function replace(html: string, spans: Span[]) {
  for (const { start, end, value } of spans.sort((a, b) => b.start - a.start)) html = html.slice(0, start) + value + html.slice(end);
  return html;
}

export function inspect(html: string) {
  const problems = new Set<string>(), assets = new Set<string>(), spans: Span[] = [];
  let incomplete = false;
  if (/<\/?(?:template|html|head|body)(?=[\s/>])/i.test(html)) problems.add("쪽 안에 문서나 템플릿 태그를 넣을 수 없습니다.");
  const fragment = parseFragment(html, {
    sourceCodeLocationInfo: true,
    onParseError(error) {
      incomplete ||= error.code.startsWith("eof-");
      problems.add("HTML 형식 오류 (" + error.code + ")");
    },
  });
  const roots = children(fragment), root = roots[0], elements = new Map<string, Tree.Element>();
  if (roots.length !== 1 || root?.tagName !== "section" || attr(root, "data-slide") === undefined ||
      fragment.childNodes.some(node => node.nodeName === "#text" && textOf(node).trim())) {
    problems.add("쪽에는 section[data-slide] 하나가 필요합니다.");
    incomplete ||= !root && !html.trim();
  }
  if (root && !root.sourceCodeLocation?.endTag) {
    problems.add("쪽을 닫는 </section>이 필요합니다.");
    incomplete = true;
  }
  for (const node of root ? children(root) : []) {
    const id = attr(node, "data-el");
    if (!id || id.length > 80 || elements.has(id)) problems.add("맨 위 요소의 data-el이 없거나 겹치거나 너무 깁니다.");
    else elements.set(id, node);
    const style = attr(node, "style");
    for (const field of geometry) {
      if ((field !== "height" || readStyle(style, field) !== null) && !Number.isFinite(readPx(style, field))) {
        problems.add((id ?? node.tagName) + "의 " + field + "에 px 값을 적어 주세요.");
      }
    }
    if (!voidTags.has(node.tagName) && node.namespaceURI.endsWith("/xhtml") && !node.sourceCodeLocation?.endTag) {
      problems.add((id ?? node.tagName) + "의 닫는 태그가 필요합니다.");
    }
  }
  function visit(node: Tree.Element) {
    if (!tags.has(node.tagName)) problems.add("<" + node.tagName + "> 태그는 허용하지 않습니다.");
    if (attr(node, "data-el") !== undefined && node.parentNode !== root) problems.add("data-el은 맨 위 요소에만 적습니다.");
    if (node.tagName === "style" && (children(node).length || !safeCss(textOf(node)))) problems.add("허용하지 않는 CSS가 있습니다.");
    for (const { name, value, prefix } of node.attrs) {
      if (!prefix && node.tagName === "button" && name === "type" && value.toLowerCase() === "button") continue;
      if (prefix || name === "data-asset" || !(attrs.has(name) || /^(?:aria|data)-[\w-]+$/.test(name))) {
        problems.add(name + " 속성은 허용하지 않습니다.");
      } else if (name === "src") {
        const loc = node.sourceCodeLocation?.attrs?.src;
        if (node.tagName !== "img" || !localImage.test(value) || !loc) problems.add("그림은 assets/ 안의 파일을 가리켜야 합니다.");
        else {
          assets.add(value);
          spans.push({ start: loc.startOffset, end: loc.endOffset, value: "data-asset" + html.slice(loc.startOffset + 3, loc.endOffset) });
        }
      } else if (name === "style" && !safeCss(value)) problems.add("인라인 style에 허용하지 않는 CSS가 있습니다.");
      else if (node.namespaceURI.endsWith("/svg") && name !== "xmlns" && name !== "style" &&
        (/[\\@]/.test(value) || /url\s*\(/i.test(value) && !/^url\(#[\w-]+\)$/.test(value))) problems.add("SVG 속성에 허용하지 않는 값이 있습니다.");
    }
    for (const child of children(node)) visit(child);
  }
  for (const node of roots) visit(node);
  return { html: problems.size ? null : replace(html, spans), problems: [...problems], assets, elements, incomplete };
}

type Page = ReturnType<typeof inspect>;
export type Value = Edit["before"] | Edit["after"];
type Field = Edit["field"];
export function targetOf(page: Page, { el, path }: Target) {
  let node = page.elements.get(el);
  for (const index of path) node = node && children(node)[index];
  return node;
}

export function structure(page: Page, target: Target): string | undefined {
  const root = page.elements.get(target.el);
  if (!root || !targetOf(page, target)) return;
  function shape(node: Tree.Element): unknown {
    return [node.tagName, attr(node, "id"), attr(node, "class"), children(node).map(shape)];
  }
  return JSON.stringify(shape(root));
}

export function valueOf(html: string, page: Page, target: Target, field: Field): Value | undefined {
  const node = targetOf(page, target);
  if (field === "removed") {
    if (!node) return true;
    const loc = node.sourceCodeLocation;
    return loc && html.slice(loc.startOffset, loc.endOffset);
  }
  if (!node) return;
  if (field === "order") {
    const value = orderValue.safeParse(attr(node, orderAttribute));
    return value.success ? value.data : null;
  }
  if (field === "text") return serialize(node);
  const style = attr(node, "style");
  return field === "color" ? readStyle(style, field) : readPx(style, field);
}

export function equal(a: Value | undefined, b: Value | undefined) {
  return typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 0.05 + Number.EPSILON * Math.max(Math.abs(a), Math.abs(b)) : a === b;
}

const textTags = new Set(["b", "i", "strong", "em", "span", "br"]);
function editableText(node: Tree.Element, value: string) {
  let invalid = false;
  const fragment = parseFragment(node, value, { onParseError: () => { invalid = true; } });
  function allowed(child: Tree.ChildNode): boolean {
    return child.nodeName === "#text" || "tagName" in child && textTags.has(child.tagName) &&
      child.attrs.every(({ name }) => name === "class" || name === "style") && child.childNodes.every(allowed);
  }
  if (invalid || !fragment.childNodes.every(allowed) || /<(?!\/?(?:b|i|strong|em|span|br)(?=[\s/>]))[!?/a-z]/i.test(value)) {
    throw new Error("글에는 b, i, strong, em, span, br 태그만 쓸 수 있습니다.");
  }
}

const colorNames = new Set(("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood " +
  "cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey " +
  "darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey " +
  "darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold " +
  "goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen " +
  "lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue " +
  "lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid " +
  "mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin " +
  "navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred " +
  "papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell " +
  "sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke " +
  "yellow yellowgreen transparent currentcolor").split(" "));

function validColor(value: string) {
  if (/^(?:#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|var\(--[\w\p{L}-]+\))$/iu.test(value) || colorNames.has(value.toLowerCase())) return true;
  const match = /^(rgba?|hsla?|hwb|(?:ok)?lab|(?:ok)?lch|color)\(\s*(.*?)\s*\)$/i.exec(value);
  if (!match) return false;
  let body = match[2];
  const name = match[1].toLowerCase();
  if (name === "color") {
    const space = /^(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz(?:-d50|-d65)?)\s+/i.exec(body);
    if (!space) return false;
    body = body.slice(space[0].length);
  }
  const legacy = body.includes(","), [channels, alpha, extra] = legacy ? [body, undefined, undefined] : body.split(/\s*\/\s*/);
  const pieces = channels.split(legacy ? /\s*,\s*/ : /\s+/);
  const opacity = legacy && pieces.length === 4 ? pieces.pop() : alpha;
  const number = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?%?$/i;
  const angle = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?(?:deg|rad|grad|turn)?$/i;
  const plain = (part: string) => number.test(part) || !legacy && part === "none";
  return extra === undefined && (!legacy || /^(rgb|hsl)/.test(name)) && pieces.length === 3 &&
    pieces.every((part, i) => {
      if (!legacy && part === "none") return true;
      if ((name.startsWith("hsl") || name === "hwb") && i === 0 || name.endsWith("lch") && i === 2) return angle.test(part);
      return plain(part) && (!legacy || !name.startsWith("hsl") || part.endsWith("%"));
    }) && (opacity === undefined || plain(opacity));
}

function escapeAttr(value: string, quote: string) {
  return value.replace(/[&<>"'\s=]/g, char =>
    (char === "&" || char === "<" || char === quote || !quote) ? "&#" + char.charCodeAt(0) + ";" : char);
}

// 엔티티와 줄바꿈이 있어도 style의 위치를 원문에 대응시킨다.
function attributeOffsets(raw: string) {
  const offsets = [0];
  for (const hit of raw.matchAll(/&(?:#x[\da-f]+;?|#\d+;?|[\da-z]+;?)|\r\n|[^]/gi)) {
    const part = hit[0], start = hit.index;
    // 등호 앞의 세미콜론 없는 이름은 HTML 속성에서 엔티티가 아니다.
    const suffix = raw[start + part.length] === "=" ? "=" : "";
    const entity = part.length > 1 && part.startsWith("&");
    const decoded = entity
      ? attr(children(parseFragment('<i a="' + part + suffix + '"></i>'))[0], "a")!.slice(0, suffix ? -1 : undefined)
      : part === "\r\n" ? "\n" : part;
    for (let i = 1; i <= decoded.length; i++) offsets.push(start + (decoded === part ? i : i === decoded.length ? part.length : 0));
  }
  return offsets;
}

function styleSpans(style: string, field: string, value: string | number | null): Span[] {
  const name = field === "fontSize" ? "font-size" : field;
  const text = typeof value === "number" ? String(Math.round(value * 100) / 100) + "px" : value;
  const pieces: { start: number; end: number; valueStart: number; valueEnd: number }[] = [];
  let quote = "", depth = 0, start = 0;
  for (let i = 0; i <= style.length; i++) {
    const char = style[i];
    if (quote) { if (char === "\\") i++; else if (char === quote) quote = ""; }
    else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (char === ";" && depth <= 0 || i === style.length) {
      const piece = style.slice(start, i), colon = piece.indexOf(":");
      if (colon > 0 && piece.slice(0, colon).trim().toLowerCase() === name) {
        const raw = piece.slice(colon + 1), valueStart = start + colon + 1 + raw.length - raw.trimStart().length;
        pieces.push({ start, end: i, valueStart, valueEnd: valueStart + raw.trim().length });
      }
      start = i + 1;
    }
  }
  if (text === null) return pieces.map(({ start, end }) => ({ start, end: end + Number(style[end] === ";"), value: "" }));
  const last = pieces.at(-1);
  if (last) return [{ start: last.valueStart, end: last.valueEnd, value: text }];
  const trimmed = style.trimEnd();
  const separator = trimmed && !trimmed.endsWith(";") ? ";" : "";
  return [{ start: style.length, end: style.length, value: separator + (trimmed ? " " : "") + name + ":" + text }];
}

export function patch(html: string, page: Page, target: Target, field: Field, value: Value) {
  const node = targetOf(page, target), loc = node?.sourceCodeLocation;
  if (!node || !loc?.startTag) throw new Error("요소가 바뀌었습니다. 다시 골라 주세요.");
  if (field === "removed") return replace(html, [{ start: loc.startOffset, end: loc.endOffset, value: "" }]);
  if (field === "order") {
    const order = loc.attrs?.[orderAttribute];
    const start = order?.startOffset ?? loc.startTag.endOffset - (html[loc.startTag.endOffset - 2] === "/" ? 2 : 1);
    const end = order?.endOffset ?? start;
    const text = value === null ? "" : (order ? "" : " ") + orderAttribute + '="' + escapeAttr(orderValue.parse(value), '"') + '"';
    return replace(html, [{ start, end, value: text }]);
  }
  if (field === "text") {
    if (!loc.endTag || ["style", "title", "desc"].includes(node.tagName) || node.namespaceURI.endsWith("/svg")) throw new Error("이 자리의 글은 고칠 수 없습니다.");
    editableText(node, String(value));
    return replace(html, [{ start: loc.startTag.endOffset, end: loc.endTag.startOffset, value: String(value) }]);
  }
  if (field === "color" && typeof value === "string" && !validColor(value)) throw new Error("CSS 색이나 var(--이름)을 적어 주세요.");
  const old = attr(node, "style") ?? "", spans = styleSpans(old, field, value as string | number | null);
  if (!spans.length) return html;
  const style = loc.attrs?.style;
  if (!style) {
    const end = loc.startTag.endOffset - (html[loc.startTag.endOffset - 2] === "/" ? 2 : 1);
    return replace(html, [{ start: end, end, value: ' style="' + escapeAttr(spans[0].value, '"') + '"' }]);
  }
  const rawAttr = html.slice(style.startOffset, style.endOffset);
  const match = /^(style\s*=\s*)(?:(["'])([^]*)\2|([^\s]+))$/i.exec(rawAttr);
  if (!match) throw new Error("style 속성의 값을 읽을 수 없습니다.");
  const quote = match[2] ?? "", raw = match[3] ?? match[4], base = style.startOffset + match[1].length + quote.length;
  const offsets = attributeOffsets(raw);
  if (offsets.length !== old.length + 1) throw new Error("style 속성의 위치를 읽을 수 없습니다.");
  if (!quote && !replace(old, [...spans])) return replace(html, [{ start: base, end: base + raw.length, value: '""' }]);
  return replace(html, spans.map(span => ({
    start: base + offsets[span.start], end: base + offsets[span.end], value: escapeAttr(span.value, quote),
  })));
}

export function editPage(html: string, edits: Edit[]) {
  const original = inspect(html);
  if (original.html === null) throw new Error(original.problems.join("\n"));
  for (const edit of edits) {
    if (edit.path.length && (edit.field === "removed" || edit.field === "order" || geometry.some(field => field === edit.field))) throw new Error("맨 위 요소만 옮기거나 지울 수 있습니다.");
    const actual = valueOf(html, original, edit, edit.field);
    if (edit.field === "removed" ? typeof actual !== "string" : !equal(actual, edit.before)) throw new Error("그 사이 바뀌었습니다. 다시 눌러 주세요.");
  }
  let next = html;
  for (const edit of edits) next = patch(next, inspect(next), edit, edit.field, edit.after);
  const result = inspect(next);
  if (result.html === null) throw new Error(result.problems.join("\n"));
  return next;
}

// 지금 허브의 선 그림(Lucide, ISC). 앱과 웹에서 같은 정적 SVG로 그린다.
import { Icon } from "@getpaseo/plugin/client/ui";

type SvgNode = readonly [name: string, attrs: Readonly<Record< string, string | number >>];
function svgText(viewBox: string, nodes: readonly SvgNode[], extra: Readonly<Record< string, string | number >> = {}): string {
  const attrs = (values: Readonly<Record< string, string | number >>) => Object.entries(values).map(([key, value]) => ` ${key}="${value}"`).join("");
  const open = "<";
  return `${open}svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attrs(extra)}>` +
    nodes.map(([name, values]) => `${open}${name}${attrs(values)}/>`).join("") + `${open}/svg>`;
}

const GLYPHS = {
  message: [["path", { d: "M7.9 20A9 9 0 1 0 4 16.1L2 22Z" }]],
  play: [["polygon", { points: "6 3 20 12 6 21 6 3" }]],
  alert: [["path", { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" }], ["path", { d: "M12 9v4" }], ["path", { d: "M12 17h.01" }]],
  unplug: [["path", { d: "m19 5 3-3" }], ["path", { d: "m2 22 3-3" }], ["path", { d: "M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z" }],
    ["path", { d: "M7.5 13.5 10 11" }], ["path", { d: "M10.5 16.5 13 14" }], ["path", { d: "m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z" }]],
  loader: [["path", { d: "M12 2v4" }], ["path", { d: "m16.2 7.8 2.9-2.9" }], ["path", { d: "M18 12h4" }], ["path", { d: "m16.2 16.2 2.9 2.9" }],
    ["path", { d: "M12 18v4" }], ["path", { d: "m4.9 19.1 2.9-2.9" }], ["path", { d: "M2 12h4" }], ["path", { d: "m4.9 4.9 2.9 2.9" }]],
  userX: [["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }], ["circle", { cx: 9, cy: 7, r: 4 }], ["path", { d: "m17 8 5 5" }], ["path", { d: "m22 8-5 5" }]],
  dots: [["circle", { cx: 12, cy: 12, r: 1 }], ["circle", { cx: 19, cy: 12, r: 1 }], ["circle", { cx: 5, cy: 12, r: 1 }]],
  menu: [["path", { d: "M4 6h16" }], ["path", { d: "M4 12h16" }], ["path", { d: "M4 18h16" }]],
  close: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
  chevronRight: [["path", { d: "m9 18 6-6-6-6" }]],
  chevronLeft: [["path", { d: "m15 18-6-6 6-6" }]],
} as const satisfies Record< string, readonly SvgNode[] >;
export type GlyphName = keyof typeof GLYPHS;

/** 선 그림 하나를 정적 SVG로. 색은 부르는 쪽이 theme.colors나 링 팔레트에서 준다. */
export function glyphSvg(name: GlyphName, color: string, fill = false): string {
  return svgText("0 0 24 24", GLYPHS[name], { fill: fill ? color : "none", stroke: color, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" });
}
export function Glyph({ name, color, size = 20, fill }: { name: GlyphName; color: string; size?: number; fill?: boolean }) {
  return <Icon icon={{ svg: glyphSvg(name, color, fill) }} size={size} />;
}

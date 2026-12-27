/**
 * 비서 링의 겹친 물결 선(승인 시안 docs/ux/mockups/fluid-ring 3안).
 * 머리의 작은 링, 물결 띠가 준비되기 전, 띠를 그릴 수 없는 기기에서 쓴다.
 * 겹마다 멈춘 SVG 하나다. 부르는 쪽이 겹을 따로 돌리고 눌러 출렁여 보이게 한다.
 */

export interface WaveLayer {
  svg: string;
  /** 한 바퀴에 걸리는 시간(초). 0이면 돌지 않는다. */
  turn: number;
  /** 거꾸로 돈다. */
  back?: boolean;
  /** 눌렸다가 돌아오는 절반의 시간(초). 0이면 누르지 않는다. */
  breath: number;
  opacity: number;
}
export interface WaveColors { a: string; b: string; c: string; mark: string }
export interface WaveShape {
  /** 물결 높이. */
  amp: number;
  /** 도는 시간에 곱하는 값. 작을수록 빠르고, 0이면 멈춘다. */
  pace: number;
  /** 고리를 세 곳에서 끊는다. */
  broken: boolean;
  /** 주황 방울의 수(0~4). */
  marks: number;
}

type Wave = readonly [turns: number, height: number, start: number];
const TAU = Math.PI * 2;
const fixed = (value: number) => value.toFixed(1);

/** 물결 고리 하나를 매끄럽게 닫힌 곡선으로. */
function ring(radius: number, waves: readonly Wave[]): string {
  const points = Array.from({ length: 48 }, (_, i) => {
    const angle = i / 48 * TAU;
    const r = waves.reduce((sum, [turns, height, start]) => sum + height * Math.sin(turns * angle + start), radius);
    return [r * Math.sin(angle), -r * Math.cos(angle)] as const;
  });
  const at = (i: number) => points[(i + 48) % 48]!;
  return `M${fixed(points[0]![0])} ${fixed(points[0]![1])}` + points.map((_, i) => {
    const [before, from, to, after] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return `C${fixed(from[0] + (to[0] - before[0]) / 6)} ${fixed(from[1] + (to[1] - before[1]) / 6)} ${fixed(to[0] - (after[0] - from[0]) / 6)} ${fixed(to[1] - (after[1] - from[1]) / 6)} ${fixed(to[0])} ${fixed(to[1])}`;
  }).join("") + "Z";
}

/** 한쪽으로 옅어지는 색 번짐. 웹에서는 이름이 화면 전체에 걸치므로 색에서 이름을 만든다(같은 이름이면 같은 색이다). */
function layer(from: string, to: string, fade: number, body: (paint: string) => string): string {
  const id = `wave${from}${to}${fade}`.replace(/[^0-9a-z]/gi, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -160 320 320"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}" stop-opacity="${fade}"/></linearGradient></defs>${body(`url(#${id})`)}</svg>`;
}

export function waveLayers({ a, b, c, mark }: WaveColors, { amp: k, pace, broken, marks }: WaveShape, small = false): WaveLayer[] {
  const cut = broken ? ' stroke-dasharray="150 46 96 60 210 34" stroke-linecap="round"' : "";
  const line = (radius: number, waves: readonly Wave[], width: number) => (paint: string) =>
    `<path d="${ring(radius, waves)}" fill="none" stroke="${paint}" stroke-width="${width}"${cut}/>`;
  const veil = (outer: string, inner: string, opacity: number) => (paint: string) =>
    `<path d="${outer}${inner}" fill="${paint}" fill-rule="evenodd" fill-opacity="${opacity}"/>`;
  const moving = (turn: number, breath: number) => ({ turn: turn * pace, breath: pace ? breath : 0 });
  if (small) return [
    { svg: layer(a, b, 0.35, line(118, [[3, 9 * k, 0.4], [5, 4 * k, 1.9]], 9)), ...moving(9, 3.1), opacity: 1 },
    { svg: layer(b, c, 0.45, line(112, [[2, 11 * k, 2.2], [4, 7 * k, 0.6]], 7)), ...moving(13, 2.4), back: true, opacity: 1 },
  ];
  const dim = broken ? 0.35 : 1;
  const layers: WaveLayer[] = [
    { svg: layer(a, b, 0.5, veil(ring(128, [[3, 9 * k, 0.2], [5, 4 * k, 1.4]]), ring(108, [[2, 8 * k, 1.1], [4, 6 * k, 0.3]]), 0.2)), ...moving(34, 5.2), opacity: dim },
    { svg: layer(b, c, 0.5, veil(ring(122, [[2, 10 * k, 2.4], [5, 5 * k, 0.8]]), ring(112, [[3, 9 * k, 2.9], [4, 5 * k, 1.7]]), 0.24)), ...moving(26, 4.1), back: true, opacity: dim },
    { svg: layer(a, b, 0.25, line(124, [[3, 8 * k, 0], [5, 5 * k, 1.2]], 2.4)), ...moving(21, 4.6), opacity: 1 },
    { svg: layer(a, c, 0.3, line(117, [[2, 9 * k, 1.8], [4, 7 * k, 0.5]], 2)), ...moving(17, 3.7), back: true, opacity: 1 },
    { svg: layer(b, a, 0.35, line(110, [[3, 7 * k, 2.6], [7, 3 * k, 0.9]], 1.6)), ...moving(29, 5.9), opacity: 1 },
  ];
  if (marks > 0) layers.push({ turn: 0, breath: pace ? 1.9 : 0, opacity: 1, svg: layer(mark, mark, 1, () => Array.from({ length: Math.min(4, marks) }, (_, i) => {
    const angle = -0.98 + i * 0.38, x = fixed(128 * Math.sin(angle)), y = fixed(-128 * Math.cos(angle));
    return `<circle cx="${x}" cy="${y}" r="17" fill="${mark}" fill-opacity="0.22"/><circle cx="${x}" cy="${y}" r="10.5" fill="${mark}"/>`;
  }).join("")) });
  return layers;
}

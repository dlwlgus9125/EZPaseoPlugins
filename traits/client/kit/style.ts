// 복사본. 원본은 plugins/kit/style.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
export const weight = { normal: "400", strong: "600" } as const;
const caption = { fontSize: 12, lineHeight: 16, fontWeight: weight.normal } as const;

export const type = {
  caption,
  label: { fontSize: 14, lineHeight: 20, fontWeight: weight.strong },
  body: { fontSize: 16, lineHeight: 24, fontWeight: weight.normal },
  heading: { fontSize: 18, lineHeight: 26, fontWeight: weight.strong },
  title: { fontSize: 22, lineHeight: 30, fontWeight: weight.strong },
  axis: caption,
} as const;

export const space = { 4: 4, 8: 8, 12: 12, 16: 16, 24: 24, 32: 32 } as const;
export const radius = { card: 16, control: 12, pill: 999 } as const;
export const pressSize = 48;
export const pressTarget = { minWidth: pressSize, minHeight: pressSize } as const;
export const readWidth = 620;
export const projectWidth = 760;
export const projectPressHeight = pressSize;

export function pressHeight(_compact: boolean): number {
  return pressSize;
}

// The SDK supplies color roles without a light/dark flag.
export function isDarkSurface(surface: string): boolean {
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(surface)?.[1];
  if (!hex) return false;
  const [red, green, blue] = (hex.length === 3 ? Array.from(hex, digit => digit.repeat(2)) : hex.match(/../g)!)
    .map(channel => parseInt(channel, 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.179;
}

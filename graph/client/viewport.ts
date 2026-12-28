// 그림을 옮기고 키우는 셈과, 작은 지도의 자리.
import { isNarrow } from "../shared/lines";
import type { Box, Point, Size } from "../shared/shape";
import { pressSize, space } from "./kit/style";

export const mapDockPadding = 2 * space[8] + 1;
/** 작은 지도를 옆에 붙일 만큼 넓은가. 휴대폰에서는 아래의 단추로 연다. */
export const hasSideMap = (body: Size) => !isNarrow(body.width) && body.height >= 360;

export interface Camera extends Point { scale: number }
export const maxScale = 2;

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const fitScale = (plot: Size, world: Size) => Math.min(maxScale, plot.width / world.width, plot.height / world.height);
export const minScale = (plot: Size, world: Size) => Math.min(0.25, fitScale(plot, world) || 0.25);
export const midpoint = (size: Size): Point => ({ x: size.width / 2, y: size.height / 2 });
export const worldPoint = (camera: Camera, point: Point): Point => ({
  x: (point.x - camera.x) / camera.scale, y: (point.y - camera.y) / camera.scale,
});

export function nodeTarget(box: Box, scale: number, world?: Size): Box {
  const width = Math.max(box.width, pressSize / scale);
  const height = Math.max(box.height, pressSize / scale);
  const x = box.x - (width - box.width) / 2;
  const y = box.y - (height - box.height) / 2;
  return {
    x: world && width <= world.width ? clamp(x, 0, world.width - width) : x,
    y: world && height <= world.height ? clamp(y, 0, world.height - height) : y,
    width, height,
  };
}

export function targetsOverlap(boxes: readonly Box[]): boolean {
  return boxes.some((a, i) => boxes.slice(i + 1).some(b =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
}

function offset(value: number, plot: number, world: number) {
  return world <= plot ? (plot - world) / 2 : clamp(value, plot - world, 0);
}

/** 그림이 화면보다 작으면 가로로는 가운데에, 세로로는 위에 붙인다. */
export function boundCamera(camera: Camera, plot: Size, world: Size): Camera {
  return {
    x: offset(camera.x, plot.width, world.width * camera.scale),
    y: world.height * camera.scale <= plot.height ? 0 : offset(camera.y, plot.height, world.height * camera.scale),
    scale: camera.scale,
  };
}

export function anchorCamera(point: Point, anchor: Point, scale: number, plot: Size, world: Size) {
  scale = clamp(scale, minScale(plot, world), maxScale);
  return boundCamera({ x: anchor.x - point.x * scale, y: anchor.y - point.y * scale, scale }, plot, world);
}

export function revealBox(camera: Camera, box: Box, plot: Size, world: Size) {
  function reveal(offset: number, start: number, size: number, available: number) {
    const near = start * camera.scale + offset;
    const length = size * camera.scale;
    if (length >= available) return offset + (available - length) / 2 - near;
    return offset + clamp(near, 0, available - length) - near;
  }
  return boundCamera({
    x: reveal(camera.x, box.x, box.width, plot.width),
    y: reveal(camera.y, box.y, box.height, plot.height), scale: camera.scale,
  }, plot, world);
}

export function mapFrame(plot: Size, world: Size, side: boolean) {
  const height = side ? clamp(Math.round(plot.height * 0.36), 160, 208) : 120;
  const width = clamp(Math.round(height * world.width / world.height), 64,
    Math.max(64, Math.min(side ? 168 : 320, plot.width - (side ? 290 : 64))));
  const scale = Math.min(width / world.width, height / world.height);
  return { width: width + 8, height: height + 8, scale,
    x: (width - world.width * scale) / 2 + 4, y: (height - world.height * scale) / 2 + 4 };
}

export function mapWindow(camera: Camera, plot: Size, world: Size, frame: ReturnType<typeof mapFrame>) {
  const near = worldPoint(camera, { x: 0, y: 0 }), far = worldPoint(camera, { x: plot.width, y: plot.height });
  const x = frame.x + clamp(near.x, 0, world.width) * frame.scale;
  const y = frame.y + clamp(near.y, 0, world.height) * frame.scale;
  const width = frame.x + clamp(far.x, 0, world.width) * frame.scale - x;
  const height = frame.y + clamp(far.y, 0, world.height) * frame.scale - y;
  const hitWidth = Math.max(pressSize, width), hitHeight = Math.max(pressSize, height);
  const hitX = clamp(x + (width - hitWidth) / 2, 4, frame.width - 4 - hitWidth);
  const hitY = clamp(y + (height - hitHeight) / 2, 4, frame.height - 4 - hitHeight);
  return { x, y, width, height, hitX, hitY, hitWidth, hitHeight };
}

export function fromMap(point: Point, frame: ReturnType<typeof mapFrame>): Point {
  return { x: (point.x - frame.x) / frame.scale, y: (point.y - frame.y) / frame.scale };
}

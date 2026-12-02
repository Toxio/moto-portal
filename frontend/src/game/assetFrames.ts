// Source rectangles in the game sprite sheets.
export type SpriteRect = readonly [x: number, y: number, width: number, height: number];
export function scaledHeight([, , width, height]: SpriteRect, targetWidth: number) {
  return Math.round((targetWidth * height) / width);
}

export const BONUS_FRAMES = {
  coin: [101, 233, 317, 331],
  star: [565, 176, 406, 401],
  mult: [1107, 178, 414, 416],
  heart: [1642, 298, 283, 261],
} as const satisfies Record<string, SpriteRect>;

export const HOLE_FRAMES = [
  [0, 0, 72, 32],
  [72, 0, 72, 36],
  [144, 0, 72, 26],
] as const satisfies readonly SpriteRect[];

export const CAR_FRAMES = [
  { rect: [0, 0, 140, 50], width: 70 },
  { rect: [140, 0, 140, 50], width: 70 },
  { rect: [280, 0, 132, 50], width: 66 },
  { rect: [412, 0, 152, 64], width: 76 },
  { rect: [564, 0, 164, 60], width: 82 },
] as const satisfies readonly { rect: SpriteRect; width: number }[];

export const TRUCK_FRAMES = [
  { rect: [0, 0, 176, 98], width: 88 },
  { rect: [176, 0, 252, 90], width: 126 },
] as const satisfies readonly { rect: SpriteRect; width: number }[];
export const SIGN_FRAMES = [
  [1104, 556, 173, 272],
  [1350, 556, 173, 272],
  [1599, 556, 176, 272],
] as const satisfies readonly SpriteRect[];
export const LAMP_FRAME = [1522, 33, 196, 492] as const satisfies SpriteRect;
export const RAIL_FRAME = [32, 669, 1018, 140] as const satisfies SpriteRect;

// The trailer overlaps the rear chassis at the fifth-wheel coupling.
export const TRUCK_TRAILER_OVERLAP = 24;

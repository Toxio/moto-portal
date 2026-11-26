// Source rectangles in the original user-supplied PNG sheets (no image rewriting).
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
  [40, 309, 590, 266],
  [704, 313, 519, 253],
  [1310, 350, 585, 209],
] as const satisfies readonly SpriteRect[];

export const CAR_FRAMES = [
  { rect: [49, 78, 669, 240], width: 70 },
  { rect: [768, 84, 665, 233], width: 70 },
  { rect: [1486, 78, 637, 239], width: 66 },
  { rect: [296, 367, 697, 294], width: 76 },
  { rect: [1072, 377, 768, 284], width: 82 },
] as const satisfies readonly { rect: SpriteRect; width: number }[];

export const BACKGROUND_FRAMES = [
  [0, 0, 2048, 252],
  [0, 256, 2048, 253],
  [0, 514, 2048, 254],
] as const satisfies readonly SpriteRect[];
export const TRUCK_FRAMES = [
  { rect: [17, 114, 851, 478], width: 88 },
  { rect: [914, 166, 1192, 421], width: 126 },
] as const satisfies readonly { rect: SpriteRect; width: number }[];
export const TREE_FRAMES = [
  [61, 45, 323, 480],
  [471, 39, 205, 486],
  [762, 69, 310, 456],
  [1143, 52, 293, 473],
] as const satisfies readonly SpriteRect[];
export const SIGN_FRAMES = [
  [1104, 556, 173, 272],
  [1350, 556, 173, 272],
  [1599, 556, 176, 272],
] as const satisfies readonly SpriteRect[];
export const LAMP_FRAME = [1522, 33, 196, 492] as const satisfies SpriteRect;
export const RAIL_FRAME = [32, 669, 1018, 140] as const satisfies SpriteRect;

// The trailer overlaps the rear chassis at the fifth-wheel coupling.
export const TRUCK_TRAILER_OVERLAP = 24;

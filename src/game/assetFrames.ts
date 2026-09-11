// Source rectangles in the original user-supplied PNG sheets (no image rewriting).
export type SpriteRect = readonly [x: number, y: number, width: number, height: number];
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

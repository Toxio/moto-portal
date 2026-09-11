export type GameStatus = 'title' | 'playing' | 'paused' | 'over';

export type ObstacleKind = 'pothole' | 'cone' | 'police' | 'car' | 'truck' | 'barrier';
export type PickupKind = 'coin' | 'mult' | 'star';
export type DecorKind = 'tree' | 'lamp' | 'sign' | 'grass';

export interface InputState {
  left: boolean;
  right: boolean;
  wheelie: boolean;
  jump: boolean;
}

export interface Actor {
  id: number;
  x: number;
  lane: number;
  w: number;
  h: number;
  kind: ObstacleKind | PickupKind | DecorKind;
  variant: number;
  passed: boolean;
  collected: boolean;
}

export function isDecor(kind: Actor['kind']): kind is DecorKind {
  return kind === 'tree' || kind === 'lamp' || kind === 'sign' || kind === 'grass';
}

export function isPickup(kind: Actor['kind']): kind is PickupKind {
  return kind === 'coin' || kind === 'mult' || kind === 'star';
}

export function isObstacle(kind: Actor['kind']): kind is ObstacleKind {
  return (
    kind === 'pothole' ||
    kind === 'cone' ||
    kind === 'police' ||
    kind === 'car' ||
    kind === 'truck' ||
    kind === 'barrier'
  );
}

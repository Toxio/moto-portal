import type { paths } from '@/generated/api';

export const roomMessagesPath = '/api/v1/community/{room}/messages';
export type CommunityRoom = paths[typeof roomMessagesPath]['get']['parameters']['path']['room'];
export const roomNames = {
  general: 'Общий чат мотоциклистов',
  repair: 'Ремонт',
  rides: 'Покатушки',
} satisfies Record<CommunityRoom, string>;

export function isCommunityRoom(value: string | null): value is CommunityRoom {
  return value !== null && Object.hasOwn(roomNames, value);
}

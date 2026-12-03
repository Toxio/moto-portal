import type { ResponseBody } from '@/lib/api';

export type PlaceType = ResponseBody<'/api/v1/map/place-types'>['items'][number];

export function placeOptions(types: PlaceType[]) {
  return types.map(({ value, label, icon }) => ({ value, label: icon + ' ' + label }));
}

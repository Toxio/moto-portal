import type { ResponseBody } from '@/lib/api';

export type MapSos = NonNullable<ResponseBody<'/api/v1/map/bikers'>['items'][number]['sos']>;
export const sosReasons = {
  flat_tire: 'Пробито колесо',
  crash: 'ДТП с мотоциклом',
  engine: 'Не заводится мотор',
  unwell: 'Стало плохо',
} satisfies Record<MapSos['reason'], string>;

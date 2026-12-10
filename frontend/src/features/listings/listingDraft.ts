import { t } from '@/lib/language';
import type { operations } from '@/generated/api';
import { ApiError, requestJson, type ResponseBody } from '@/lib/api';

export type ListingDraft = ResponseBody<'/api/v1/listing-drafts/{id}'>;
export type DraftFields = ListingDraft['fields'];

type DraftMutation =
  | 'answerListingDraft'
  | 'reserveDraftPhoto'
  | 'orderDraftPhotos'
  | 'cancelListingDraft'
  | 'publishListingDraft';
type Body<K extends DraftMutation> = operations[K]['requestBody']['content']['application/json'];
type Result<K extends DraftMutation> =
  operations[K]['responses'][200]['content']['application/json'];
export type DraftAnswer = Body<'answerListingDraft'>['fields'];

const draftsUrl = '/api/v1/listing-drafts';
const draftUrl = (id: string) => draftsUrl + '/' + encodeURIComponent(id);
function send<K extends DraftMutation>(url: string, method: string, body: Body<K>) {
  return requestJson<Result<K>>(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const listingDraftApi = {
  open(id: string | null, signal?: AbortSignal, type?: DraftFields['type']) {
    return requestJson<ListingDraft>(
      id ? draftUrl(id) : draftsUrl + (type ? '?type=' + type : ''),
      {
        ...(id
          ? { method: 'GET' }
          : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
        signal,
      },
    );
  },
  answer(draft: ListingDraft, clientMessageId: string, fields: DraftAnswer) {
    return send<'answerListingDraft'>(draftUrl(draft.id) + '/messages', 'POST', {
      version: draft.version,
      clientMessageId,
      fields,
    });
  },
  reservePhoto(draft: ListingDraft) {
    return send<'reserveDraftPhoto'>(draftUrl(draft.id) + '/media', 'POST', {
      version: draft.version,
    });
  },
  uploadPhoto(uploadUrl: string, file: Blob) {
    return requestJson<ListingDraft>(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    });
  },
  orderPhotos(draft: ListingDraft, ids: string[]) {
    return send<'orderDraftPhotos'>(draftUrl(draft.id) + '/media/order', 'PUT', {
      version: draft.version,
      ids,
    });
  },
  cancel(draft: ListingDraft) {
    return send<'cancelListingDraft'>(draftUrl(draft.id), 'DELETE', { version: draft.version });
  },
  publish(draft: ListingDraft) {
    return send<'publishListingDraft'>(draftUrl(draft.id) + '/publish', 'POST', {
      version: draft.version,
    });
  },
};

const fieldLabels: Record<string, string> = {
  type: 'тип',
  title: 'название',
  description: 'описание',
  brand: 'марка',
  model: 'модель',
  year: 'год',
  mileageKm: 'пробег',
  category: 'категория',
  partId: 'деталь',
  price: 'цена',
  currency: 'валюта',
  condition: 'состояние',
  city: 'город',
  phone: 'Телефон',
  publicEmail: 'Публичный email',
  contactName: 'Контактное лицо',
  media: 'фотографии',
};
export function draftError(error: unknown) {
  if (!(error instanceof ApiError)) return t('Связь с сервером прервалась. Повторите попытку.');
  if (error.status === 404) return t('Черновик или фотография недоступны.');
  if (error.status === 409)
    return t('Черновик изменился. Загрузите актуальную версию, чтобы продолжить.');
  if (error.code === 'PHOTO_LIMIT')
    return t('Уже добавлено восемь фотографий. Уберите одну, чтобы загрузить другую.');
  if (error.code === 'MEDIA_STORAGE_FULL')
    return t('Хранилище фотографий заполнено. Попробуйте позже.');
  if (error.status === 413) return t('Файл слишком большой. Выберите фотографию до 8 МБ.');
  if (error.status === 415 || error.code === 'INVALID_PHOTO')
    return t(
      'Выберите обычное фото JPEG, PNG или WebP до 32 Мп и 12 000 пикселей по каждой стороне.',
    );
  if (error.status === 400 || error.status === 422) {
    const fields = error.fields
      .map((f) => fieldLabels[f.path.split(/[./]/).pop() ?? ''])
      .filter(Boolean);
    return fields.length
      ? t('Проверьте поля: ') + fields.map(t).join(', ') + '.'
      : t('Проверьте введённые данные и выбранное фото.');
  }
  return t('Сервер не смог выполнить запрос. Повторите попытку.');
}

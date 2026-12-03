import { bilingualDescriptions } from './description-fields.js';
import { getModelByName, Resource } from '@adminjs/prisma';
import type { PrismaClient } from '@prisma/client';
import {
  ValidationError,
  type ResourceWithOptions,
  type ActionContext,
  type ActionResponse,
  type ActionRequest,
} from 'adminjs';

import { placeWebsite, setPlacePhoto } from '../place-card.js';
import { DraftError } from '../drafts/access.js';
import { mapRegions } from '../auth/profile.js';
import type { SubmissionState } from '@prisma/client';

const fields = {
  MapPlace: [
    'title',
    'titleUk',
    'kind',
    'region',
    'address',
    'addressUk',
    'lat',
    'lng',
    'description',
    'descriptionUk',
    'website',
    'imageUrl',
    'contactEmail',
    'paymentConfirmed',
    'state',
    'reason',
  ],
  PortalEvent: ['state', 'reason'],
  JournalModel: [
    'brand',
    'model',
    'type',
    'country',
    'countryUk',
    'year',
    'engineVolume',
    'power',
    'description',
    'descriptionUk',
    'imageUrl',
  ],
  JournalVideo: ['title', 'titleUk', 'youtubeId', 'channel', 'description', 'descriptionUk'],
} as const;
type Id = keyof typeof fields;
export function canManagePortal(resource: string, action: string) {
  return (
    Object.hasOwn(fields, resource) &&
    (['list', 'show', 'edit'].includes(action) ||
      (resource !== 'PortalEvent' && ['new', 'delete'].includes(action)))
  );
}
export function portalResources(
  db: PrismaClient,
  eventPhotos: string,
  rejectionReason: string,
  placePhoto: string,
): ResourceWithOptions[] {
  return (Object.keys(fields) as Id[]).map((id) => {
    const event = id === 'PortalEvent';
    const columns = event
      ? [
          'title',
          'city',
          'date',
          'endDate',
          'timezone',
          'location',
          'description',
          'imageUrl',
          'sourceUrl',
          'gallery',
          'authorId',
          'state',
          'reason',
        ]
      : id === 'MapPlace'
        ? [...fields.MapPlace, 'authorId', 'createdAt']
        : fields[id];
    const access = (context: ActionContext) => context.currentAdmin?.role === 'admin';
    const readAction = (action: 'list' | 'show') => ({
      isAccessible: access,
      after: async <T extends ActionResponse>(
        response: T,
        _request: ActionRequest,
        ctx: ActionContext,
      ) => {
        await db.staffAuditLog.create({
          data: {
            actorId: ctx.currentAdmin!.id!,
            resource: id,
            action,
            recordId: ctx.record?.id(),
          },
        });
        return response;
      },
    });
    const save = async (request: ActionRequest, _response: unknown, ctx: ActionContext) => {
      const recordId = ctx.record?.id();
      const input = request.payload ?? {};
      if (!ctx.record)
        ctx.record = ctx.resource.build({
          ...(id === 'MapPlace' && { state: 'approved' }),
          ...Object.fromEntries(
            Object.entries(input).filter(([key]) =>
              (fields[id] as readonly string[]).includes(key),
            ),
          ),
        });
      if (request.method !== 'post') return { record: ctx.record.toJSON(ctx.currentAdmin) };
      function invalid(key: string, msg: string): never {
        throw new ValidationError({ [key]: { message: msg } });
      }
      function str(key: string, max = 200) {
        const value = input[key];
        if (typeof value !== 'string' || !value.trim() || value.length > max)
          invalid(key, 'Проверьте значение поля.');
        return value.trim();
      }
      function num(key: string, min: number, max: number) {
        const n = typeof input[key] === 'number' ? input[key] : Number(str(key));
        if (!Number.isInteger(n) || n < min || n > max) invalid(key, 'Недопустимое число.');
        return n;
      }
      function translation(key: string, max: number) {
        if (!(key in input)) return undefined;
        return input[key] == null || input[key] === '' ? null : str(key, max);
      }
      const row = await db.$transaction(async (tx) => {
        let saved;
        if (id === 'PortalEvent') {
          const state = input.state;
          if (!recordId || (state !== 'approved' && state !== 'rejected'))
            invalid('state', 'Выберите решение.');
          const reason = state === 'rejected' ? str('reason', 1000) : '';
          const changed = await tx.portalEvent.updateMany({
            where: { id: recordId, state: 'pending' },
            data: { state, reason },
          });
          if (!changed.count) invalid('state', 'Заявка уже рассмотрена.');
          saved = await tx.portalEvent.findUniqueOrThrow({ where: { id: recordId } });
        } else if (id === 'MapPlace') {
          const kind = str('kind', 120);
          if (!(await tx.mapPlaceType.findUnique({ where: { id: kind }, select: { id: true } })))
            invalid('kind', 'Выберите тип места.');
          const region = str('region');
          if (!mapRegions.includes(region)) invalid('region', 'Выберите регион.');
          const state = (input.state || (recordId ? undefined : 'approved')) as SubmissionState;
          if (!['approved', 'rejected', 'pending'].includes(state))
            invalid('state', 'Выберите статус.');
          const paymentConfirmed =
            input.paymentConfirmed === true || input.paymentConfirmed === 'true';
          if (kind === 'shop' && state === 'approved' && !paymentConfirmed)
            invalid('paymentConfirmed', 'Подтвердите оплату перед публикацией магазина.');
          const coordinate = (key: string, limit: number) => {
            const value =
              typeof input[key] === 'number' ? input[key] : Number(str(key).replace(',', '.'));
            if (!Number.isFinite(value) || Math.abs(value) > limit)
              invalid(key, 'Проверьте координаты.');
            return value;
          };
          let website: string | undefined;
          try {
            website =
              input.website === undefined
                ? undefined
                : placeWebsite(input.website ? str('website', 2048) : '');
          } catch (e) {
            if (e instanceof DraftError) invalid('website', e.message);
            throw e;
          }
          const imageUrl =
            input.imageUrl === undefined ? undefined : input.imageUrl ? str('imageUrl', 100) : '';
          const data = {
            kind,
            website,
            imageUrl,
            titleUk: translation('titleUk', 120),
            addressUk: translation('addressUk', 240),
            descriptionUk: translation('descriptionUk', 1200),
            title: str('title', 120),
            region,
            address: str('address', 240),
            description: input.description ? str('description', 1200) : '',
            contactEmail: input.contactEmail ? str('contactEmail', 254) : '',
            lat: coordinate('lat', 85),
            lng: coordinate('lng', 180),
            state,
            paymentConfirmed,
            reason: state === 'rejected' ? str('reason', 1000) : '',
          };
          saved = recordId
            ? await tx.mapPlace.update({ where: { id: recordId }, data })
            : await tx.mapPlace.create({ data });
          if (imageUrl !== undefined) {
            try {
              await setPlacePhoto(tx, saved.id, imageUrl, ctx.currentAdmin!.id!);
            } catch (e) {
              if (e instanceof DraftError) invalid('imageUrl', e.message);
              throw e;
            }
          }
        } else if (id === 'JournalVideo') {
          const youtubeId = str('youtubeId');
          if (!/^[\w-]{11}$/.test(youtubeId))
            invalid('youtubeId', 'Введите 11 символов ID YouTube.');
          const data = {
            youtubeId,
            title: str('title'),
            titleUk: translation('titleUk', 200),
            channel: str('channel'),
            description: str('description', 4000),
            descriptionUk: translation('descriptionUk', 4000),
          };
          saved = recordId
            ? await tx.journalVideo.update({ where: { id: recordId }, data })
            : await tx.journalVideo.create({ data });
        } else {
          const imageUrl = str('imageUrl', 2048),
            type = str('type');
          if (!URL.canParse(imageUrl) || new URL(imageUrl).protocol !== 'https:')
            invalid('imageUrl', 'Введите HTTPS-ссылку.');
          if (!['sport', 'chopper', 'touring', 'cruiser', 'enduro', 'retro'].includes(type))
            invalid('type', 'Выберите тип.');
          const data = {
            brand: str('brand'),
            model: str('model'),
            type,
            country: str('country'),
            year: num('year', 1880, 2100),
            power: num('power', 1, 2000),
            engineVolume: num('engineVolume', 1, 20000),
            imageUrl,
            description: str('description', 10000),
            descriptionUk: translation('descriptionUk', 10000),
            countryUk: translation('countryUk', 200),
          };
          saved = recordId
            ? await tx.journalModel.update({ where: { id: recordId }, data })
            : await tx.journalModel.create({ data });
        }
        await tx.staffAuditLog.create({
          data: {
            actorId: ctx.currentAdmin!.id!,
            action: recordId ? 'edit' : 'new',
            resource: id,
            recordId: saved.id,
          },
        });
        return saved;
      });
      return {
        record: ctx.resource.build(row).toJSON(ctx.currentAdmin),
        redirectUrl: ctx.h.resourceUrl({ resourceId: id }),
        notice: { type: 'success', message: 'Сохранено' },
      };
    };
    return {
      resource: new Resource({
        model: {
          ...getModelByName(id),
          fields: getModelByName(id)
            .fields.filter((field: { kind: string }) => field.kind !== 'object')
            .map((field: object) => ({ ...field, isReadOnly: false })),
        },
        client: db,
      }),
      options: {
        id,
        navigation: event || id === 'MapPlace' ? null : { name: 'Journal', icon: 'BookOpen' },
        titleProperty: id === 'JournalModel' ? 'model' : 'title',
        listProperties:
          id === 'MapPlace'
            ? ['title', 'kind', 'region', 'state', 'paymentConfirmed', 'createdAt']
            : event
              ? ['title', 'city', 'date', 'state']
              : id === 'JournalModel'
                ? ['brand', 'model', 'year']
                : ['title', 'channel'],
        showProperties: [...columns],
        editProperties: [...fields[id]],
        filterProperties:
          id === 'MapPlace'
            ? ['state', 'kind', 'region', 'paymentConfirmed']
            : event
              ? ['state', 'city']
              : id === 'JournalModel'
                ? ['brand', 'type']
                : ['channel'],
        ...(id === 'MapPlace' && { sort: { sortBy: 'createdAt', direction: 'desc' as const } }),
        properties: {
          ...(id === 'MapPlace' && {
            kind: { reference: 'MapPlaceType' },
            region: { availableValues: mapRegions.map((value) => ({ value, label: value })) },
            lat: { type: 'float', props: { step: 'any', min: -85, max: 85 } },
            lng: { type: 'float', props: { step: 'any', min: -180, max: 180 } },
            ...bilingualDescriptions,
            description: { ...bilingualDescriptions.description, isRequired: false },
            website: { isRequired: false, props: { type: 'url' } },
            imageUrl: { isRequired: false, components: { edit: placePhoto, show: eventPhotos } },
            contactEmail: { isRequired: false, props: { type: 'email' } },
            paymentConfirmed: { isRequired: false },
            reason: {
              type: 'textarea',
              isRequired: false,
              components: { edit: rejectionReason },
              props: { required: true, maxLength: 1000 },
            },
          }),
          ...(id.startsWith('Journal') && bilingualDescriptions),
          ...(event && {
            reason: {
              type: 'textarea',
              components: { edit: rejectionReason },
              props: { required: true, maxLength: 1000 },
            },
            imageUrl: { components: { show: eventPhotos } },
            gallery: { components: { show: eventPhotos } },
          }),
          state: {
            availableValues: [
              { value: 'pending', label: 'На рассмотрении' },
              { value: 'approved', label: 'Опубликовано' },
              { value: 'rejected', label: 'Отклонено' },
            ],
          },
          type: {
            availableValues: Object.entries({
              sport: 'Спорт',
              chopper: 'Чоппер',
              touring: 'Турист',
              cruiser: 'Круизер',
              enduro: 'Эндуро',
              retro: 'Ретро',
            }).map(([value, label]) => ({ value, label })),
          },
        },
        actions: {
          list: readAction('list'),
          show: readAction('show'),
          edit: { isAccessible: access, handler: save },
          new: { isAccessible: event ? false : access, isVisible: !event, handler: save },
          delete: {
            guard: 'confirmPortalDelete',
            isAccessible: event ? false : access,
            isVisible: !event,
            handler: async (req, _res, ctx) => {
              if (req.method !== 'post' || !ctx.record)
                throw new ValidationError({}, { message: 'Недопустимый запрос' });
              const recordId = ctx.record.id();
              await db.$transaction(async (tx) => {
                if (id === 'MapPlace') await tx.mapPlace.delete({ where: { id: recordId } });
                else if (id === 'JournalVideo')
                  await tx.journalVideo.delete({ where: { id: recordId } });
                else if (id === 'JournalModel')
                  await tx.journalModel.delete({ where: { id: recordId } });
                await tx.staffAuditLog.create({
                  data: {
                    actorId: ctx.currentAdmin!.id!,
                    action: 'delete',
                    recordId,
                    resource: id,
                  },
                });
              });
              return {
                record: ctx.record.toJSON(ctx.currentAdmin),
                redirectUrl: ctx.h.resourceUrl({ resourceId: id }),
              };
            },
          },
          bulkDelete: { isAccessible: false, isVisible: false },
          search: { isAccessible: false, isVisible: false },
        },
      },
    };
  });
}

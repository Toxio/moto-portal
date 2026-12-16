import { purgeListingPhotos } from '../listing-photos.js';
import { randomUUID } from 'node:crypto';
import {
  ListingCondition,
  ListingStatus,
  Prisma,
  type Listing,
  type PrismaClient,
} from '@prisma/client';
import {
  ForbiddenError,
  ValidationError,
  flat,
  type ActionContext,
  type ActionRequest,
} from 'adminjs';
import { gearKinds } from '../gear.js';
import { adminBikeIcon, profileBikeIcons } from '../auth/profile.js';
import { createPasswordUser } from '../auth/password.js';
import { contactPhone } from '../phone.js';
import { currencies, types } from '../catalog.js';
import { DraftError } from '../drafts/access.js';
import { cleanAnswer, listingFromDraft } from '../drafts/data.js';
import { draftFieldsSchema } from '../drafts/schema.js';
import { recordStaffAction } from './audit.js';

export const editable = {
  Listing: [
    'title',
    'description',
    'type',
    'category',
    'partId',
    'brand',
    'model',
    'year',
    'mileageKm',
    'price',
    'currency',
    'condition',
    'city',
    'phone',
    'contactName',
    'publicEmail',
    'status',
    'isPremium',
    'source',
    'imageUrls',
  ],
  User: ['nickname', 'email', 'city', 'bikeIcon', 'role'],
  ListingSourceLabel: ['name', 'nameUk'],
  MapPlaceType: ['name', 'nameUk', 'icon'],
  MotorcycleBrand: ['name', 'nameUk'],
  MotorcycleType: ['label', 'labelUk', 'imageUrl'],
  BikePart: ['name', 'nameUk', 'description', 'descriptionUk'],
  GearBrand: ['name', 'nameUk', 'kinds'],
  GearMaterial: ['name', 'nameUk', 'kinds'],
};
export type ResourceId = keyof typeof editable;
export const newUserFields = ['nickname', 'email', 'role', 'password'];
type Fields = Record<string, unknown>;
const limits = draftFieldsSchema.properties;

function invalid(key: string, message: string): never {
  throw new ValidationError({ [key]: { message } });
}

function text(fields: Fields, key: string, max: number, allowEmpty = false) {
  const value = fields[key];
  if (typeof value !== 'string' || value.trim().length > max || (!allowEmpty && !value.trim()))
    invalid(key, 'Введите текст длиной до ' + max + ' символов.');
  return value.trim();
}

function ukField(fields: Fields, key: string, max: number) {
  if (!(key in fields)) return undefined;
  return fields[key] == null ? null : text(fields, key, max, true) || null;
}

function option<T extends string>(fields: Fields, key: string, choices: readonly T[]): T {
  const value = choices.find((choice) => choice === fields[key]);
  if (!value) invalid(key, 'Выберите значение из списка.');
  return value;
}

function number(
  fields: Fields,
  key: string,
  range: { minimum: number; maximum: number; type: string },
) {
  const raw = fields[key];
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+(?:\.\d+)?$/.test(raw)))
    invalid(key, 'Введите число.');
  const value = Number(raw);
  if (
    !Number.isFinite(value) ||
    value < range.minimum ||
    value > range.maximum ||
    (range.type === 'integer' && !Number.isInteger(value))
  )
    invalid(key, 'Введите число в допустимом диапазоне.');
  return value;
}

function photoUrls(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 8)
    invalid('imageUrls', 'Укажите от 1 до 8 фотографий.');
  return Array.from(value, (item: unknown) => {
    const src = typeof item === 'string' ? item.trim() : '';
    const url = URL.parse(src, 'https://la-moto.invalid');
    const local =
      src.startsWith('/') &&
      !src.startsWith('//') &&
      url?.origin === 'https://la-moto.invalid' &&
      (/^\/api\/v1\/media\/[\da-f-]{36}$/i.test(url.pathname) ||
        /\.(?:png|jpe?g|webp|avif|gif)$/i.test(url.pathname));
    const remote =
      /^https:\/\//i.test(src) && url?.protocol === 'https:' && !url.username && !url.password;
    if (src.length > 2048 || src.includes('\\') || (!local && !remote))
      invalid('imageUrls', 'Укажите HTTPS-ссылку или локальный путь к фотографии.');
    return src;
  });
}

function dictionaryPhoto(fields: Fields) {
  const value = text(fields, 'imageUrl', 2048);
  if (
    (!/^https:\/\//i.test(value) && !/^\/(?!\/)/.test(value)) ||
    value.includes('\\') ||
    !URL.canParse(value, 'https://la-moto.invalid')
  )
    invalid('imageUrl', 'Укажите HTTPS-ссылку или путь к фото на сайте.');
  return value;
}
function userChanges(fields: Fields, self: boolean) {
  const data: Prisma.UserUpdateInput = {};
  if ('nickname' in fields) data.nickname = text(fields, 'nickname', 160);
  if ('city' in fields) data.city = text(fields, 'city', 120, true);
  if ('bikeIcon' in fields) data.bikeIcon = option(fields, 'bikeIcon', profileBikeIcons);
  if ('email' in fields) {
    const email = fields.email === null ? '' : text(fields, 'email', 254, true);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      invalid('email', 'Введите адрес электронной почты.');
    data.email = email || null;
  }
  if ('role' in fields) {
    data.role = option(fields, 'role', ['user', 'admin'] as const);
    if (self && data.role !== 'admin')
      invalid('role', 'Собственному аккаунту нужно оставить роль администратора.');
  }
  return data;
}

function stale(): never {
  throw new ValidationError(
    {},
    { message: 'Объявление изменилось. Обновите страницу и повторите правку.' },
  );
}

function listingFields(fields: Fields) {
  const data: Partial<
    Omit<Listing, 'price' | 'motorcycle' | 'gearSeason' | 'gearMaterial' | 'gearSizes'> & {
      price: number;
    }
  > = {};
  for (const key of ['contactName', 'publicEmail'] as const) {
    if (key in fields)
      data[key] =
        fields[key] == null ? null : text(fields, key, limits[key].maxLength, true) || null;
  }
  if (data.publicEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.publicEmail))
    invalid('publicEmail', 'Введите email.');
  if ('phone' in fields) data.phone = contactPhone(fields.phone, invalid);
  for (const key of ['title', 'description', 'city'] as const)
    if (key in fields) data[key] = text(fields, key, limits[key].maxLength);
  for (const key of ['brand', 'model', 'partId'] as const)
    if (key in fields)
      data[key] =
        fields[key] === null || fields[key] === ''
          ? null
          : text(fields, key, limits[key].maxLength);
  for (const key of ['year', 'mileageKm'] as const)
    if (key in fields)
      data[key] =
        fields[key] === null || fields[key] === '' ? null : number(fields, key, limits[key]);
  if ('price' in fields) data.price = number(fields, 'price', limits.price);
  if (typeof data.price === 'number' || typeof data.year === 'number') {
    cleanAnswer(
      {
        price: typeof data.price === 'number' ? data.price : undefined,
        year: typeof data.year === 'number' ? data.year : undefined,
      },
      invalid,
    );
  }
  if ('currency' in fields) data.currency = option(fields, 'currency', currencies);
  if ('type' in fields) data.type = option(fields, 'type', types);
  if ('condition' in fields)
    data.condition = option(fields, 'condition', Object.values(ListingCondition));
  if ('category' in fields)
    data.category =
      fields.category === null || fields.category === '' ? null : text(fields, 'category', 200);
  if ('status' in fields) data.status = option(fields, 'status', Object.values(ListingStatus));
  if ('source' in fields) data.source = fields.source ? text(fields, 'source', 200) : null;
  if ('isPremium' in fields) {
    if (typeof fields.isPremium !== 'boolean') invalid('isPremium', 'Укажите признак премиум.');
    data.isPremium = fields.isPremium;
  }
  if ('imageUrls' in fields) {
    const images = photoUrls(fields.imageUrls);
    data.imageUrls = images;
    data.imageUrl = images[0];
  }

  return data;
}

async function saveListing(tx: Prisma.TransactionClient, id: string, fields: Fields) {
  const row = await tx.listing.findUniqueOrThrow({ where: { id, deletedAt: null } });
  if (
    'revision' in fields &&
    number(fields, 'revision', { type: 'integer', minimum: 0, maximum: 2147483647 }) !==
      row.revision
  )
    stale();
  const data = listingFields(fields);
  if ('source' in data) {
    await validateSource(tx, data.source);
    if (!data.source && !row.ownerId)
      invalid('source', 'У объявления без продавца должен быть источник.');
    if (row.externalId && row.source !== data.source)
      invalid('source', 'Источник связан с ID импортированной публикации.');
  }
  const type = data.type ?? row.type;
  if (row.type === 'gear' && type !== 'gear')
    Object.assign(data, {
      gearKind: null,
      gearSubtype: null,
      gearGender: null,
      gearSeason: null,
      gearMaterial: null,
      gearSizes: [],
    });
  if (row.type === 'part' && type !== 'part')
    Object.assign(data, { dealMode: 'sale', partKind: null, negotiable: false });
  if (type === 'motorcycle') {
    const category = data.category === undefined ? row.category : data.category;
    if (category && !(await tx.motorcycleType.findUnique({ where: { id: category } }))) {
      if (row.type === type || (data.category && data.category !== row.category))
        invalid('category', 'Выберите категорию мотоцикла.');
      data.category = null;
    }
    for (const key of ['brand', 'model', 'year', 'mileageKm'] as const) {
      // Old imported motorcycles can have unknown values. New motorcycles and
      // previously filled characteristics follow the catalogue's publication rules.
      if (
        (row.type !== type || row[key] !== null) &&
        (data[key] === undefined ? row[key] : data[key]) == null
      )
        invalid(key, 'Заполните поле для мотоцикла.');
    }
    if (row.type !== type) {
      data.partId = null;
    } else if (data.partId) invalid('partId', 'Поле доступно для запчастей.');
  } else {
    if (row.type !== type) {
      data.brand = data.model = data.year = data.mileageKm = null;
      if (type === 'gear') data.partId = null;
    } else {
      for (const key of ['year', 'mileageKm'] as const)
        if (data[key] != null && data[key] !== row[key])
          invalid(key, 'Поле доступно для мотоциклов.');
      if (type !== 'part' && data.partId) invalid('partId', 'Поле доступно для запчастей.');
    }
    data.category = type === 'gear' ? 'gear' : 'parts';
  }
  if (type === 'part') {
    if (row.type !== type && !data.partId) invalid('partId', 'Выберите деталь из справочника.');
    if (
      typeof data.partId === 'string' &&
      !(await tx.bikePart.findUnique({ where: { id: data.partId }, select: { id: true } }))
    )
      invalid('partId', 'Выберите деталь из справочника.');
    if (row.partId && data.partId === null) invalid('partId', 'Выберите деталь из справочника.');
  }
  const [updated] = await tx.listing.updateManyAndReturn({
    where: { id, revision: row.revision },
    data: { ...data, revision: { increment: 1 } },
  });
  return updated ?? stale();
}

export function gearDictionary(resource: string): resource is 'GearBrand' | 'GearMaterial' {
  return resource === 'GearBrand' || resource === 'GearMaterial';
}
function gearKey(resource: string, key: string) {
  return gearDictionary(resource) && /^kinds\.\d+$/.test(key);
}

async function saveGearEntry(
  tx: Prisma.TransactionClient,
  resource: 'GearBrand' | 'GearMaterial',
  fields: Fields,
  id?: string,
) {
  const brand = resource === 'GearBrand';
  const previous = id
    ? brand
      ? await tx.gearBrand.findUniqueOrThrow({ where: { id } })
      : await tx.gearMaterial.findUniqueOrThrow({ where: { id } })
    : undefined;
  const name = 'name' in fields || !previous ? text(fields, 'name', 120) : previous.name;
  const kinds = fields.kinds ?? previous?.kinds;
  if (
    !Array.isArray(kinds) ||
    !kinds.length ||
    kinds.some((k) => typeof k !== 'string' || !Object.hasOwn(gearKinds, k))
  )
    invalid('kinds', 'Выберите хотя бы один вид экипировки.');
  const data = { name, nameUk: ukField(fields, 'nameUk', 120), kinds: [...new Set<string>(kinds)] };
  if (!previous) return brand ? tx.gearBrand.create({ data }) : tx.gearMaterial.create({ data });
  const saved = brand
    ? await tx.gearBrand.update({ where: { id }, data })
    : await tx.gearMaterial.update({ where: { id }, data });
  if (resource === 'GearBrand' && name !== previous.name) {
    await tx.listing.updateMany({
      where: { type: 'gear', brand: previous.name },
      data: { brand: name, revision: { increment: 1 } },
    });
    await tx.$executeRaw`UPDATE listing_drafts SET fields=jsonb_set(fields,'{brand}',to_jsonb(${name}::text)),version=version+1,"updatedAt"=now() WHERE status='active' AND fields->>'type'='gear' AND fields->>'brand'=${previous.name}`;
  }
  return saved;
}

async function savePlaceType(tx: Prisma.TransactionClient, fields: Fields, id?: string) {
  const name = text(fields, 'name', 120),
    nameUk = text(fields, 'nameUk', 120);
  const icon = text(fields, 'icon', 32).normalize('NFC');
  if (
    Array.from(new Intl.Segmenter().segment(icon)).length !== 1 ||
    !/\p{Extended_Pictographic}/u.test(icon)
  )
    invalid('icon', 'Введите один эмодзи для метки.');
  try {
    const data = { name, nameUk, icon };
    return id
      ? await tx.mapPlaceType.update({ where: { id }, data })
      : await tx.mapPlaceType.create({ data });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const field = Array.isArray(e.meta?.target) ? String(e.meta.target[0]) : 'name';
      invalid(field, 'Это значение уже используется другим типом места.');
    }
    throw e;
  }
}

const readRecord = (db: PrismaClient, id: string, resource: ResourceId) => {
  const where = { id };
  if (resource === 'ListingSourceLabel') return db.listingSourceLabel.findUniqueOrThrow({ where });
  if (resource === 'MapPlaceType') return db.mapPlaceType.findUniqueOrThrow({ where });
  if (resource === 'GearBrand') return db.gearBrand.findUniqueOrThrow({ where });
  if (resource === 'GearMaterial') return db.gearMaterial.findUniqueOrThrow({ where });
  if (resource === 'Listing')
    return db.listing.findUniqueOrThrow({ where: { ...where, deletedAt: null } });
  if (resource === 'User') return db.user.findUniqueOrThrow({ where });
  if (resource === 'MotorcycleBrand') return db.motorcycleBrand.findUniqueOrThrow({ where });
  if (resource === 'MotorcycleType') return db.motorcycleType.findUniqueOrThrow({ where });
  return db.bikePart.findUniqueOrThrow({ where });
};

function formFields(resource: ResourceId, row: Fields) {
  const fields: Fields = { id: row.id };
  for (const key of editable[resource]) fields[key] = row[key];
  if (resource === 'Listing') {
    fields.revision = row.revision;
    fields.price = String(row.price);
    if (Array.isArray(row.imageUrls) && !row.imageUrls.length) fields.imageUrls = [row.imageUrl];
  }
  return fields;
}

async function validateSource(tx: Prisma.TransactionClient, source: string | null | undefined) {
  if (
    source &&
    !(await tx.listingSourceLabel.findUnique({ where: { id: source }, select: { id: true } }))
  )
    invalid('source', 'Выберите источник из справочника.');
}

export async function prepareListing(
  tx: Prisma.TransactionClient,
  actorId: string | null,
  fields: Fields,
) {
  const data = listingFields(fields);
  await validateSource(tx, data.source);
  const images = data.imageUrls ?? invalid('imageUrls', 'Добавьте хотя бы одну фотографию.');
  if (
    data.type === 'motorcycle' &&
    data.category &&
    !(await tx.motorcycleType.findUnique({ where: { id: data.category } }))
  )
    invalid('category', 'Выберите категорию мотоцикла.');
  const publication = listingFromDraft(
    {
      ...data,
      partKind: data.partKind ?? undefined,
      brand: data.brand ?? undefined,
      model: data.model ?? undefined,
      year: data.year ?? undefined,
      partId: data.partId ?? undefined,
      condition: data.condition === 'for_parts' ? 'for-parts' : data.condition,
    },
    data.source ? null : actorId,
    images,
    invalid,
  );
  if (
    publication.partId &&
    !(await tx.bikePart.findUnique({ where: { id: publication.partId }, select: { id: true } }))
  )
    invalid('partId', 'Выберите деталь из справочника.');
  return { ...publication, source: data.source, status: data.status, isPremium: data.isPremium };
}

async function saveSourceLabel(tx: Prisma.TransactionClient, fields: Fields, id?: string) {
  const name = !id || 'name' in fields ? text(fields, 'name', 80) : undefined;
  const nameUk = ukField(fields, 'nameUk', 80);
  try {
    return id
      ? await tx.listingSourceLabel.update({ where: { id }, data: { name, nameUk } })
      : await tx.listingSourceLabel.create({ data: { name: name!, nameUk } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      invalid('name', 'Такой источник уже существует.');
    throw error;
  }
}

async function createUser(tx: Prisma.TransactionClient, fields: Fields) {
  const role = option(fields, 'role', ['user', 'admin'] as const);
  const { nickname, email, password } = fields;
  try {
    return await createPasswordUser(
      tx,
      {
        nickname: typeof nickname === 'string' ? nickname : '',
        email: typeof email === 'string' ? email : '',
        password: typeof password === 'string' ? password : '',
      },
      role,
    );
  } catch (error) {
    if (error instanceof DraftError && error.fields)
      throw new ValidationError(
        Object.fromEntries(error.fields.map(({ path, message }) => [path, { message }])),
      );
    throw error;
  }
}

export function newRecord(db: PrismaClient, resource: ResourceId) {
  return async (request: ActionRequest, _response: unknown, context: ActionContext) => {
    const actorId = context.currentAdmin?.id;
    if (!actorId) throw new ForbiddenError('forbiddenError');
    const payload = request.payload ?? {};
    const allowed = resource === 'User' ? newUserFields : editable[resource];
    const allowedKey = (key: string) =>
      allowed.includes(key) ||
      gearKey(resource, key) ||
      (resource === 'Listing' && /^imageUrls\.[0-7]$/.test(key));
    // AdminJS includes this record in validation responses. Only echo displayable form fields.
    const displayFields = Object.fromEntries(
      Object.entries(payload).filter(([key]) => key !== 'password' && allowedKey(key)),
    );
    context.record = context.resource.build(
      resource === 'User' ? { role: 'user', ...displayFields } : displayFields,
    );
    if (request.method === 'get') return { record: context.record.toJSON(context.currentAdmin) };
    if (request.method !== 'post') throw new ForbiddenError('forbiddenError');
    if (Object.keys(payload).some((key) => !allowedKey(key)))
      throw new ValidationError({}, { message: 'В форме есть недопустимые поля.' });

    const fields = flat.unflatten<Fields, Fields>(payload);
    const row = await db.$transaction(async (tx) => {
      let saved;
      if (resource === 'User') saved = await createUser(tx, fields);
      else if (resource === 'Listing')
        saved = await tx.listing.create({ data: await prepareListing(tx, actorId, fields) });
      else if (resource === 'ListingSourceLabel') saved = await saveSourceLabel(tx, fields);
      else if (resource === 'MapPlaceType') saved = await savePlaceType(tx, fields);
      else if (gearDictionary(resource)) saved = await saveGearEntry(tx, resource, fields);
      else if (resource === 'MotorcycleBrand')
        saved = await tx.motorcycleBrand.create({
          data: { name: text(fields, 'name', 120), nameUk: ukField(fields, 'nameUk', 120) },
        });
      else if (resource === 'MotorcycleType')
        saved = await tx.motorcycleType.create({
          data: {
            labelUk: ukField(fields, 'labelUk', 120),
            label: text(fields, 'label', 120),
            imageUrl: dictionaryPhoto(fields),
          },
        });
      else
        saved = await tx.bikePart.create({
          data: {
            id: randomUUID(),
            name: text(fields, 'name', 160),
            nameUk: ukField(fields, 'nameUk', 160),
            descriptionUk: ukField(fields, 'descriptionUk', 4000),
            description: text(fields, 'description', 4000),
          },
        });
      await recordStaffAction(tx, { actorId, recordId: saved.id, resource, action: 'new' });
      return saved;
    });
    return {
      record: context.resource.build(formFields(resource, row)).toJSON(context.currentAdmin),
      redirectUrl: context.h.resourceUrl({ resourceId: resource }),
      notice: { message: 'successfullyCreated', type: 'success' as const },
    };
  };
}

export function editRecord(db: PrismaClient, resource: ResourceId) {
  return async (request: ActionRequest, _response: unknown, context: ActionContext) => {
    const actorId = context.currentAdmin?.id;
    const recordId = context.record?.id();
    if (!actorId || !recordId) throw new ForbiddenError('forbiddenError');
    const json = (row: Fields) =>
      context.resource.build(formFields(resource, row)).toJSON(context.currentAdmin);
    const event = { actorId, recordId, resource };
    if (request.method === 'get') {
      const row = await readRecord(db, recordId, resource);
      await recordStaffAction(db, { ...event, action: 'show' });
      return { record: json(row) };
    }
    if (request.method !== 'post') throw new ForbiddenError('forbiddenError');
    const { id, ...payload } = request.payload ?? {};
    const allowed = editable[resource];
    if (
      (id !== undefined && id !== recordId) ||
      !Object.keys(payload).some((key) => key !== 'revision') ||
      Object.keys(payload).some(
        (key) =>
          !allowed.includes(key) &&
          !gearKey(resource, key) &&
          !(resource === 'Listing' && (key === 'revision' || /^imageUrls\.[0-7]$/.test(key))),
      )
    )
      throw new ValidationError({}, { message: 'В форме есть недопустимые поля.' });
    // AdminJS merges validation responses into the open form. Retain the attempted values
    // and the version the administrator opened so the same form can be corrected.
    context.record = context.resource.build({ id: recordId, ...payload });
    const fields = flat.unflatten<Fields, Fields>(payload);
    const row = await db.$transaction(async (tx) => {
      let saved;
      if (resource === 'Listing') saved = await saveListing(tx, recordId, fields);
      else if (resource === 'ListingSourceLabel')
        saved = await saveSourceLabel(tx, fields, recordId);
      else if (resource === 'User') {
        saved = await tx.user.update({
          where: { id: recordId },
          data: userChanges(fields, actorId === recordId),
        });
        if (saved.role !== 'admin' && saved.bikeIcon === adminBikeIcon) {
          if (fields.role !== 'user')
            invalid('bikeIcon', 'Эта иконка доступна только администраторам.');
          saved = await tx.user.update({ where: { id: recordId }, data: { bikeIcon: '🏍️' } });
        }
      } else if (resource === 'MapPlaceType') {
        const previous = await tx.mapPlaceType.findUniqueOrThrow({ where: { id: recordId } });
        saved = await savePlaceType(tx, { ...previous, ...fields }, recordId);
      } else if (gearDictionary(resource))
        saved = await saveGearEntry(tx, resource, fields, recordId);
      else if (resource === 'MotorcycleBrand') {
        const previous = await tx.motorcycleBrand.findUniqueOrThrow({ where: { id: recordId } });
        const name = 'name' in fields ? text(fields, 'name', 120) : previous.name;
        saved = await tx.motorcycleBrand.update({
          where: { id: recordId },
          data: { name, nameUk: ukField(fields, 'nameUk', 120) },
        });
        if (name !== previous.name) {
          await tx.listing.updateMany({
            where: { brand: previous.name, type: { not: 'gear' } },
            data: { brand: name, revision: { increment: 1 } },
          });
          await tx.$executeRaw`UPDATE listing_drafts SET fields=jsonb_set(fields,'{brand}',to_jsonb(${name}::text)), version=version+1,"updatedAt"=now() WHERE status='active' AND fields->>'type' IS DISTINCT FROM 'gear' AND fields->>'brand'=${previous.name}`;
        }
      } else if (resource === 'MotorcycleType')
        saved = await tx.motorcycleType.update({
          where: { id: recordId },
          data: {
            labelUk: ukField(fields, 'labelUk', 120),
            label: 'label' in fields ? text(fields, 'label', 120) : undefined,
            imageUrl: 'imageUrl' in fields ? dictionaryPhoto(fields) : undefined,
          },
        });
      else
        saved = await tx.bikePart.update({
          where: { id: recordId },
          data: {
            name: 'name' in fields ? text(fields, 'name', 160) : undefined,
            nameUk: ukField(fields, 'nameUk', 160),
            descriptionUk: ukField(fields, 'descriptionUk', 4000),
            description: 'description' in fields ? text(fields, 'description', 4000) : undefined,
          },
        });
      await recordStaffAction(tx, { ...event, action: 'edit' });
      return saved;
    });
    if (resource === 'Listing') await purgeListingPhotos(recordId);
    return {
      record: json(row),
      redirectUrl: context.h.resourceUrl({ resourceId: resource }),
      notice: { message: 'successfullyUpdated', type: 'success' as const },
    };
  };
}

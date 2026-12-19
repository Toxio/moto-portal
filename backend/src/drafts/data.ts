import { contactPhone, validateMessengerPhone } from '../phone.js';
import { gearChanges } from '../gear.js';
import { Prisma } from '@prisma/client';
import { DraftError } from './access.js';
import type { DraftFields } from './schema.js';

export function mediaUrl(id: string, thumbnail = false) {
  return '/api/v1/media/' + encodeURIComponent(id) + (thumbnail ? '/thumbnail' : '');
}

export function invalidField(path: string, message: string): never {
  throw new DraftError(400, 'INVALID_DRAFT', message, [{ path, message }]);
}

export async function getDraftDto(tx: Prisma.TransactionClient, id: string) {
  const draft = await tx.listingDraft.findUniqueOrThrow({
    where: { id },
    include: {
      conversation: {
        select: {
          messages: {
            select: { clientMessageId: true, fields: true },
            orderBy: { version: 'asc' },
          },
        },
      },
      media: {
        where: { status: { not: 'removed' } },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true, status: true },
      },
    },
  });
  return {
    id: draft.id,
    version: draft.version,
    status: draft.status,
    fields: draft.fields,
    messages: draft.conversation?.messages ?? [],
    media: draft.media.map(({ id, status }) => ({
      id,
      status,
      imageUrl: mediaUrl(id),
      thumbnailUrl: mediaUrl(id, true),
    })),
    ...(draft.listingId && { listingId: draft.listingId }),
  };
}

export function cleanAnswer(input: DraftFields, invalid = invalidField): DraftFields {
  const answer = Object.fromEntries(
    Object.entries(input).map(([key, value]) => {
      if (key === 'phone') return [key, contactPhone(value, invalid)];
      if (typeof value !== 'string') return [key, value];
      const trimmed = value.trim();
      if (!trimmed) invalid(key, 'Введите значение поля.');
      return [key, trimmed];
    }),
  ) as DraftFields;
  if (answer.motorcycle) {
    const { phone, email, contact, ...details } = answer.motorcycle;
    if (answer.phone === undefined && phone !== undefined)
      answer.phone = contactPhone(phone, invalid);
    if (answer.publicEmail === undefined && typeof email === 'string')
      answer.publicEmail = email.trim() || null;
    if (answer.contactName === undefined && typeof contact === 'string')
      answer.contactName = contact.trim() || null;
    answer.motorcycle = details;
  }
  if (!Object.keys(answer).length) invalid('fields', 'Добавьте хотя бы одно поле.');
  if (answer.year !== undefined && answer.year > new Date().getUTCFullYear() + 1)
    invalid('year', 'Проверьте год выпуска.');
  if (answer.price !== undefined && new Prisma.Decimal(answer.price).decimalPlaces() > 2)
    invalid('price', 'Укажите цену с точностью до сотых.');
  return answer;
}

export async function mergeAnswer(
  tx: Prisma.TransactionClient,
  current: DraftFields,
  answer: DraftFields,
) {
  const fields = { ...current };
  if (answer.title !== undefined || answer.description !== undefined) delete fields.descriptionReviewed;
  if (answer.type && answer.type !== fields.type) {
    delete fields.descriptionReviewed;
    delete fields.category;
    delete fields.partId;
    delete fields.brand;
    delete fields.model;
    delete fields.year;
  }
  if (
    answer.brand &&
    answer.brand !== current.brand &&
    (answer.type ?? fields.type) !== 'gear' &&
    !(await tx.motorcycleBrand.findUnique({ where: { name: answer.brand } }))
  )
    invalidField('brand', 'Выберите марку из справочника.');
  Object.assign(
    fields,
    (answer.type ?? fields.type) === 'gear'
      ? await gearChanges(tx, fields.gearKind, answer, invalidField)
      : answer,
  );
  if (answer.phone !== undefined || answer.allowViber !== undefined || answer.allowTelegram !== undefined)
    validateMessengerPhone(fields, invalidField);
  if (fields.type !== 'gear') {
    delete fields.gearKind;
    delete fields.gearGender;
    delete fields.gearSubtype;
    delete fields.gearSeason;
    delete fields.gearMaterial;
    delete fields.gearSizes;
  }
  if (fields.type !== 'part') {
    delete fields.partKind;
    delete fields.dealMode;
    delete fields.negotiable;
  } else if (fields.dealMode && fields.dealMode !== 'sale') {
    delete fields.price;
    delete fields.currency;
    delete fields.negotiable;
  }
  if (fields.type !== 'motorcycle') {
    if (!fields.brand) delete fields.brand;
    delete fields.model;
    delete fields.year;
    delete fields.category;
    delete fields.motorcycle;
    delete fields.mileageKm;
  } else if (
    fields.category &&
    !(await tx.motorcycleType.findUnique({ where: { id: fields.category } }))
  ) {
    invalidField('category', 'Выберите категорию мотоцикла.');
  }
  if (fields.category === null) delete fields.category;
  if (fields.mileageKm === null) delete fields.mileageKm;
  if (fields.type !== 'part') {
    delete fields.partId;
  } else if (
    answer.partId &&
    !(await tx.bikePart.findUnique({ where: { id: answer.partId }, select: { id: true } }))
  ) {
    invalidField('partId', 'Выберите деталь из справочника.');
  }
  return fields;
}

export function listingFromDraft(
  fields: DraftFields,
  ownerId: string | null,
  imageUrls: string[],
  invalid = invalidField,
): Prisma.ListingUncheckedCreateInput {
  function required<K extends keyof DraftFields>(key: K): NonNullable<DraftFields[K]> {
    return fields[key] ?? invalid(key, 'Заполните поле перед публикацией.');
  }
  validateMessengerPhone(fields, invalid);
  const type = required('type');
  const unpriced = type === 'part' && fields.dealMode && fields.dealMode !== 'sale';
  const condition = type === 'motorcycle' ? (fields.condition ?? 'used') : required('condition');
  return {
    ownerId,
    type,
    allowTelegram: fields.allowTelegram,
    allowViber: fields.allowViber,
    phone: fields.phone,
    contactName: fields.contactName,
    publicEmail: fields.publicEmail,
    title: required('title'),
    description: required('description'),
    price: unpriced ? 0 : required('price'),
    currency: unpriced
      ? 'UAH'
      : type === 'motorcycle'
        ? (fields.currency ?? 'USD')
        : required('currency'),
    city: type === 'motorcycle' ? (fields.city ?? '') : required('city'),
    condition: condition === 'for-parts' ? 'for_parts' : condition,
    category: type === 'part' ? 'parts' : type === 'gear' ? 'gear' : fields.category,
    ...(type === 'motorcycle' && {
      motorcycle: fields.motorcycle,
      brand: ownerId === null ? fields.brand : required('brand'),
      model: ownerId === null ? fields.model : required('model'),
      year: ownerId === null ? fields.year : required('year'),
      mileageKm: ownerId === null ? fields.mileageKm : required('mileageKm'),
    }),
    ...(type === 'gear' && {
      brand: fields.brand,
      gearKind: fields.gearKind,
      gearGender: fields.gearGender,
      gearSubtype: fields.gearSubtype,
      gearSeason: fields.gearSeason,
      gearMaterial: fields.gearMaterial,
      gearSizes: fields.gearSizes,
    }),
    ...(type === 'part' && {
      partId: required('partId'),
      brand: fields.brand,
      dealMode: fields.dealMode,
      partKind: fields.partKind,
      negotiable: !unpriced && fields.negotiable,
    }),
    imageUrl: imageUrls[0] ?? '/listing-placeholder.svg',
    imageUrls,
  };
}

import { purgeListingPhotos } from '../listing-photos.js';
import { bilingualDescriptions } from './description-fields.js';
import { canManagePortal, portalResources } from './portal-resources.js';
import { Resource, getModelByName } from '@adminjs/prisma';
import { Prisma, type PrismaClient, type UserRole } from '@prisma/client';
import {
  ForbiddenError,
  ValidationError,
  flat,
  type ActionContext,
  type ActionRequest,
  type ActionResponse,
  type Before,
  type ResourceOptions,
  type ResourceWithOptions,
} from 'adminjs';
import { recordStaffAction } from './audit.js';

import { gearKinds } from '../gear.js';
import {
  gearDictionary,
  editable,
  editRecord,
  newRecord,
  newUserFields,
  type ResourceId,
} from './edit.js';
import { profileBikeIcons } from '../auth/profile.js';
import { passwordLimits } from '../auth/password.js';
type ReadAction = 'list' | 'show' | 'search';

const dictionaries = [
  'ListingSourceLabel',
  'MapPlaceType',
  'BikePart',
  'MotorcycleBrand',
  'MotorcycleType',
  'GearBrand',
  'GearMaterial',
] as const;
type Dictionary = (typeof dictionaries)[number];
function isDictionary(resource: string): resource is Dictionary {
  return dictionaries.some((id) => id === resource);
}

async function deleteDictionaryItem(
  tx: Prisma.TransactionClient,
  resource: Dictionary,
  id: string,
) {
  if (resource === 'ListingSourceLabel')
    return (
      (await tx.listingSourceLabel.deleteMany({ where: { id, listings: { none: {} } } })).count ===
      1
    );
  if (resource === 'MapPlaceType') {
    // Includes pending and rejected applications, which also retain their type.
    return (await tx.mapPlaceType.deleteMany({ where: { id, places: { none: {} } } })).count === 1;
  }
  const field =
    resource === 'GearMaterial'
      ? 'gearMaterial'
      : resource === 'BikePart'
        ? 'partId'
        : resource === 'MotorcycleType'
          ? 'category'
          : 'brand';
  const value =
    resource === 'GearBrand'
      ? (await tx.gearBrand.findUniqueOrThrow({ where: { id } })).name
      : resource === 'MotorcycleBrand'
        ? (await tx.motorcycleBrand.findUniqueOrThrow({ where: { id } })).name
        : id;
  const listing = await tx.listing.findFirst({
    where: {
      [field]: value,
      ...(gearDictionary(resource) && { type: 'gear' }),
      ...(resource === 'MotorcycleBrand' && { type: { not: 'gear' as const } }),
      ...(resource === 'MotorcycleType' && { type: 'motorcycle' }),
    },
    select: { id: true },
  });
  const draft =
    !listing &&
    (await tx.listingDraft.findFirst({
      where: {
        status: 'active',
        ...(gearDictionary(resource) && { AND: { fields: { path: ['type'], equals: 'gear' } } }),
        ...(resource === 'MotorcycleBrand' && {
          NOT: { fields: { path: ['type'], equals: 'gear' } },
        }),
        fields: { path: [field], equals: value },
      },
      select: { id: true },
    }));
  if (listing || draft) return false;
  if (resource === 'MotorcycleBrand') await tx.motorcycleBrand.delete({ where: { id } });
  else if (resource === 'MotorcycleType') await tx.motorcycleType.delete({ where: { id } });
  else if (resource === 'GearBrand') await tx.gearBrand.delete({ where: { id } });
  else if (resource === 'GearMaterial') await tx.gearMaterial.delete({ where: { id } });
  else await tx.bikePart.delete({ where: { id } });
  return true;
}

export function canUseAdminAction(role: UserRole, resource: string, action: string) {
  if (canManagePortal(resource, action)) return role === 'admin';
  return (
    role === 'admin' &&
    Object.hasOwn(editable, resource) &&
    (['list', 'show', 'search', 'edit', 'new'].includes(action) ||
      ((resource === 'Listing' || isDictionary(resource)) && action === 'delete'))
  );
}

function staffId(context: ActionContext) {
  const id = context.currentAdmin?.id;
  if (!id) throw new ForbiddenError('forbiddenError');
  return id;
}

// The adapter uses substring matching for string fields, including opaque IDs.
function listingFilters(where: Prisma.ListingWhereInput): Prisma.ListingWhereInput {
  const result = { ...where, deletedAt: null };
  for (const key of ['id', 'ownerId'] as const) {
    const filter = where[key];
    if (filter && typeof filter === 'object' && typeof filter.contains === 'string')
      result[key] = filter.contains;
  }
  if (typeof where.title === 'object' && where.title.contains)
    result.title = { ...where.title, mode: 'insensitive' };
  return result;
}

// Restrict the adapter's model itself. Hiding a UI column alone still returns it in record.params.
class StaffResource extends Resource {
  constructor(db: PrismaClient, id: ResourceId, columns: string[]) {
    const model: Prisma.DMMF.Model = getModelByName(id);
    super({
      client: db,
      model: {
        ...model,
        fields: model.fields
          .filter((field) => columns.includes(field.name))
          // Present foreign IDs as scalars, without auto-populating associated records.
          .map((field) => ({ ...field, isReadOnly: false })),
      },
    });
    if (id === 'Listing') {
      this.manager = {
        ...this.manager,
        findUnique: (args) =>
          db.listing.findUnique({ ...args, where: { ...args.where, deletedAt: null } }),
        count: (args) => db.listing.count({ ...args, where: listingFilters(args.where) }),
        findMany: (args) => db.listing.findMany({ ...args, where: listingFilters(args.where) }),
      };
    }
  }

  protected override prepareReturnValues(params: Record<string, unknown>) {
    const values = super.prepareReturnValues(params);
    if (Prisma.Decimal.isDecimal(values.price)) values.price = values.price.toString();
    return values;
  }
}

function validateQuery(filterColumns: string[], columns: string[]): Before {
  return (request) => {
    const query = flat.flatten(request.query ?? {});
    for (const [key, value] of Object.entries(query)) {
      const [filterName] = key.slice('filters.'.length).split('~~');
      if (
        (key.startsWith('filters.') && !filterColumns.includes(filterName)) ||
        (key === 'sortBy' && !columns.includes(String(value))) ||
        (key === 'searchProperty' && !filterColumns.includes(String(value)))
      )
        throw new ValidationError({}, { message: 'Неизвестное поле поиска.' });
      if (
        (key === 'perPage' || key === 'page') &&
        (!Number.isSafeInteger(Number(value)) ||
          Number(value) < 1 ||
          (key === 'perPage' && Number(value) > 100))
      )
        throw new ValidationError({}, { message: 'Недопустимая страница выдачи.' });
    }
    return request;
  };
}

export function adminResources(
  db: PrismaClient,
  dictionaryValues: string,
  eventPhotos: string,
  rejectionReason: string,
  placePhoto: string,
  listingCategory: string,
): ResourceWithOptions[] {
  function configure(
    id: ResourceId,
    options: Required<
      Pick<
        ResourceOptions,
        'titleProperty' | 'listProperties' | 'showProperties' | 'filterProperties' | 'sort'
      >
    >,
  ): ResourceWithOptions {
    const visible = (action: string) => (context: ActionContext) =>
      canUseAdminAction(context.currentAdmin?.role, id, action);
    const checkQuery = validateQuery(options.filterProperties, options.showProperties);
    const readAction = (action: ReadAction) => ({
      isAccessible: visible(action),
      isVisible: action === 'search' ? false : visible(action),
      after: async <T extends ActionResponse>(
        result: T,
        _req: ActionRequest,
        context: ActionContext,
      ) => {
        // Autocomplete results only identify users and don't display their email.
        if (id === 'User' && action === 'search') {
          for (const record of result.records) delete record.params.email;
        }
        await recordStaffAction(db, {
          actorId: staffId(context),
          action,
          resource: id,
          recordId: context.record?.id(),
        });
        return result;
      },
    });
    const disabled = { isAccessible: false, isVisible: false };
    const actions: ResourceOptions['actions'] = {
      list: { ...readAction('list'), before: checkQuery },
      show: readAction('show'),
      search: { ...readAction('search'), before: checkQuery },
      new: {
        isAccessible: visible('new'),
        isVisible: visible('new'),
        handler: newRecord(db, id),
        layout: id === 'User' ? newUserFields : editable[id].filter((key) => key !== 'status'),
      },
      delete: disabled,
      bulkDelete: disabled,
      edit: {
        isAccessible: visible('edit'),
        isVisible: visible('edit'),
        handler: editRecord(db, id),
      },
    };
    if (id === 'Listing' || isDictionary(id)) {
      actions.delete = {
        isAccessible: visible('delete'),
        isVisible: visible('delete'),
        guard: id === 'Listing' ? 'confirmListingDelete' : 'confirmDictionaryDelete',
        handler: async (request, _reply, context) => {
          const record = context.record!;
          if (request.method !== 'post') throw new ForbiddenError('forbiddenError');
          const recordId = record.id();
          const deleted = await db.$transaction(async (tx) => {
            if (id === 'Listing')
              await tx.listing.update({
                where: { id: recordId, deletedAt: null },
                data: { deletedAt: new Date(), status: 'archived', revision: { increment: 1 } },
              });
            else if (!(await deleteDictionaryItem(tx, id, recordId))) return false;
            await recordStaffAction(tx, {
              actorId: staffId(context),
              action: 'delete',
              resource: id,
              recordId,
            });
            return true;
          });
          if (deleted && id === 'Listing') await purgeListingPhotos(recordId);
          return {
            record: record.toJSON(context.currentAdmin),
            redirectUrl: context.h.resourceUrl({ resourceId: id }),
            notice: deleted
              ? {
                  message: id === 'Listing' ? 'Объявление удалено.' : 'Элемент справочника удалён.',
                  type: 'success',
                }
              : {
                  message:
                    id === 'MapPlaceType'
                      ? 'Тип используется в месте или заявке.'
                      : 'Элемент используется в объявлении или активном черновике.',
                  type: 'error',
                },
          };
        },
      };
    }
    if (id === 'Listing') {
      actions.search = {
        ...actions.search,
        handler: async (request, _reply, context) => {
          const query = request.params.query?.trim() ?? '';
          const rows = await db.listing.findMany({
            where: {
              deletedAt: null,
              ...(query && {
                OR: [{ id: query }, { title: { contains: query, mode: 'insensitive' } }],
              }),
            },
            select: { id: true, title: true },
            orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
            take: 50,
          });
          return {
            records: rows.map((row) => context.resource.build(row).toJSON(context.currentAdmin)),
          };
        },
      };
    }
    return {
      resource: new StaffResource(db, id, [...options.showProperties, ...editable[id]]),
      options: {
        id,
        ...options,
        navigation: isDictionary(id) ? { name: 'Dictionaries', icon: 'BookOpen' } : null,
        editProperties: editable[id],
        properties:
          id === 'User'
            ? {
                bikeIcon: {
                  availableValues: profileBikeIcons.map((value) => ({ value, label: value })),
                },
                city: { isRequired: false },
                email: {
                  description:
                    'При создании этот адрес используется для входа. Позже здесь можно изменить контактную почту.',
                  props: { type: 'email' },
                },
                password: {
                  type: 'password',
                  isRequired: true,
                  props: { autoComplete: 'new-password', ...passwordLimits },
                },
              }
            : {
                ...(id === 'MapPlaceType' && {
                  icon: {
                    description:
                      'Один эмодзи для маркера, например 🔧. У каждого типа свой значок.',
                  },
                }),
                ...(gearDictionary(id) && {
                  kinds: {
                    components: { list: dictionaryValues },
                    isArray: true,
                    availableValues: Object.entries(gearKinds).map(([value, k]) => ({
                      value,
                      label: k.label,
                    })),
                  },
                }),
                ...(id === 'BikePart' && bilingualDescriptions),
                ...(id === 'Listing' && {
                  description: { type: 'textarea' },
                  category: { components: { edit: listingCategory } },
                  partId: { reference: 'BikePart' },
                  source: {
                    reference: 'ListingSourceLabel',
                    description:
                      'Источник внешней публикации. Для объявления продавца на портале оставьте поле пустым.',
                  },
                  price: { props: { step: '0.01', min: 0 } },
                  imageUrls: {
                    isArray: true,
                    isDraggable: true,
                    description: 'Первая фотография станет обложкой.',
                  },
                }),
              },
        actions,
      },
    };
  }
  return [
    ...portalResources(db, eventPhotos, rejectionReason, placePhoto),
    configure('Listing', {
      titleProperty: 'title',
      listProperties: ['title', 'ownerId', 'price', 'currency', 'status', 'publishedAt'],
      showProperties: [
        'id',
        'title',
        'description',
        'ownerId',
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
        'source',
        'status',
        'isPremium',
        'publishedAt',
        'imageUrls',
      ],
      filterProperties: ['id', 'title', 'ownerId', 'status', 'publishedAt', 'type'],
      sort: { sortBy: 'publishedAt', direction: 'desc' },
    }),
    configure('User', {
      titleProperty: 'nickname',
      listProperties: ['nickname', 'email', 'role', 'city', 'createdAt'],
      showProperties: ['id', 'nickname', 'email', 'role', 'city', 'bikeIcon', 'createdAt'],
      filterProperties: ['id', 'nickname', 'role', 'createdAt'],
      sort: { sortBy: 'createdAt', direction: 'desc' },
    }),
    ...(['GearBrand', 'GearMaterial'] as const).map((id) =>
      configure(id, {
        titleProperty: 'name',
        listProperties: ['name', 'kinds'],
        showProperties: ['id', 'name', 'nameUk', 'kinds'],
        filterProperties: ['name'],
        sort: { sortBy: 'name', direction: 'asc' },
      }),
    ),
    configure('ListingSourceLabel', {
      titleProperty: 'name',
      listProperties: ['name', 'nameUk'],
      showProperties: ['id', 'name', 'nameUk'],
      filterProperties: ['id', 'name', 'nameUk'],
      sort: { sortBy: 'name', direction: 'asc' },
    }),
    configure('MapPlaceType', {
      titleProperty: 'name',
      listProperties: ['icon', 'name', 'nameUk'],
      showProperties: ['id', 'icon', 'name', 'nameUk'],
      filterProperties: ['name', 'nameUk'],
      sort: { sortBy: 'name', direction: 'asc' },
    }),
    configure('MotorcycleBrand', {
      titleProperty: 'name',
      listProperties: ['name'],
      showProperties: ['id', 'name', 'nameUk'],
      filterProperties: ['name'],
      sort: { sortBy: 'name', direction: 'asc' },
    }),
    configure('MotorcycleType', {
      titleProperty: 'label',
      listProperties: ['label', 'imageUrl'],
      showProperties: ['id', 'label', 'labelUk', 'imageUrl'],
      filterProperties: ['label'],
      sort: { sortBy: 'label', direction: 'asc' },
    }),
    configure('BikePart', {
      titleProperty: 'name',
      listProperties: ['id', 'name'],
      showProperties: ['id', 'name', 'nameUk', 'description', 'descriptionUk'],
      filterProperties: ['id', 'name'],
      sort: { sortBy: 'name', direction: 'asc' },
    }),
  ];
}

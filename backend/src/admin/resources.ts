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

import { editable, editRecord, newRecord, newUserFields, type ResourceId } from './edit.js';
import { bikeIcons } from '../auth/profile.js';
import { passwordLimits } from '../auth/password.js';
type ReadAction = 'list' | 'show' | 'search';

export function canUseAdminAction(role: UserRole, resource: string, action: string) {
  return (
    role === 'admin' &&
    Object.hasOwn(editable, resource) &&
    (['list', 'show', 'search', 'edit', 'new'].includes(action) ||
      (resource === 'Listing' && action === 'delete'))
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
    if (typeof filter === 'object' && typeof filter.contains === 'string')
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

export function adminResources(db: PrismaClient): ResourceWithOptions[] {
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
        layout:
          id === 'User'
            ? newUserFields
            : editable[id].filter((key) => key !== 'status' && key !== 'source'),
      },
      delete: disabled,
      bulkDelete: disabled,
      edit: {
        isAccessible: visible('edit'),
        isVisible: visible('edit'),
        handler: editRecord(db, id),
      },
    };
    if (id === 'Listing') {
      actions.delete = {
        isAccessible: visible('delete'),
        isVisible: visible('delete'),
        guard: 'confirmListingDelete',
        handler: async (request, _reply, context) => {
          const record = context.record!;
          if (request.method !== 'post') throw new ForbiddenError('forbiddenError');
          const recordId = record.id();
          await db.$transaction(async (tx) => {
            await tx.listing.update({
              where: { id: recordId, deletedAt: null },
              data: { deletedAt: new Date(), status: 'archived', revision: { increment: 1 } },
            });
            await recordStaffAction(tx, {
              actorId: staffId(context),
              action: 'delete',
              resource: 'Listing',
              recordId,
            });
          });
          return {
            record: record.toJSON(context.currentAdmin),
            redirectUrl: context.h.resourceUrl({ resourceId: id }),
            notice: { message: 'Объявление удалено.', type: 'success' },
          };
        },
      };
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
        navigation: ['BikePart', 'MotorcycleBrand', 'MotorcycleType'].includes(id)
          ? { name: 'Dictionaries', icon: 'BookOpen' }
          : null,
        editProperties: editable[id],
        properties:
          id === 'User'
            ? {
                bikeIcon: { availableValues: bikeIcons.map((value) => ({ value, label: value })) },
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
                description: { type: 'textarea' },
                ...(id === 'Listing' && {
                  partId: { reference: 'BikePart' },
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
    configure('MotorcycleBrand', {
      titleProperty: 'name',
      listProperties: ['name'],
      showProperties: ['id', 'name'],
      filterProperties: ['name'],
      sort: { sortBy: 'name', direction: 'asc' },
    }),
    configure('MotorcycleType', {
      titleProperty: 'label',
      listProperties: ['label', 'imageUrl'],
      showProperties: ['id', 'label', 'imageUrl'],
      filterProperties: ['label'],
      sort: { sortBy: 'label', direction: 'asc' },
    }),
    configure('BikePart', {
      titleProperty: 'name',
      listProperties: ['id', 'name'],
      showProperties: ['id', 'name', 'description'],
      filterProperties: ['id', 'name'],
      sort: { sortBy: 'name', direction: 'asc' },
    }),
  ];
}

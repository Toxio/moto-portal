import type { Currency, ListingType } from '@prisma/client';
import { conditions, currencies, mileageKmSchema, partSaleProperties, types } from '../catalog.js';

import { phoneSchema } from '../phone.js';
import { motorcycleSchema } from '../motorcycles.js';
import { gearProperties, type GearFields } from '../gear.js';
export type DraftFields = GearFields & {
  motorcycle?: Record<string, string | string[] | number | boolean>;
  type?: ListingType;
  title?: string;
  description?: string;
  descriptionReviewed?: boolean;
  price?: number;
  currency?: Currency;
  condition?: (typeof conditions)[number];
  city?: string;
  allowTelegram?: boolean;
  allowViber?: boolean;
  contactName?: string | null;
  publicEmail?: string | null;
  phone?: string | null;
  dealMode?: 'sale' | 'exchange' | 'free';
  partKind?: 'original' | 'aftermarket';
  negotiable?: boolean;
  brand?: string | null;
  model?: string;
  year?: number;
  mileageKm?: number | null;
  category?: string | null;
  partId?: string;
};

const text = { type: 'string' } as const;
const term = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength });
const enumString = (values: readonly string[]) => ({ type: 'string', enum: values });

export const draftFieldsSchema = {
  $id: 'DraftFields',
  type: 'object',
  properties: {
    gearKind: { anyOf: [gearProperties.gearKind, { type: 'null' }] },
    gearSubtype: { anyOf: [gearProperties.gearSubtype, { type: 'null' }] },
    gearGender: { anyOf: [gearProperties.gearGender, { type: 'null' }] },
    gearSizes: gearProperties.gearSizes,
    gearSeason: { anyOf: [gearProperties.gearSeason, { type: 'null' }] },
    gearMaterial: { anyOf: [gearProperties.gearMaterial, { type: 'null' }] },
    motorcycle: motorcycleSchema,
    type: enumString(types),
    title: term(160),
    description: term(4000),
    descriptionReviewed: { type: 'boolean' },
    price: { type: 'number', minimum: 0, maximum: 9999999999.99 },
    currency: enumString(currencies),
    condition: enumString(conditions),
    city: term(120),
    allowTelegram: { type: 'boolean' },
    allowViber: { type: 'boolean' },
    phone: phoneSchema,
    contactName: { ...term(100), nullable: true },
    publicEmail: { type: 'string', format: 'email', maxLength: 254, nullable: true },
    ...partSaleProperties,
    brand: { ...term(120), nullable: true },
    model: term(120),
    year: { type: 'integer', minimum: 1800, maximum: 9999 },
    mileageKm: { ...mileageKmSchema, nullable: true },
    category: { anyOf: [term(200), { type: 'null' }] },
    partId: term(200),
  },
  additionalProperties: false,
} as const;

export const versionProperty = { type: 'integer', minimum: 0 } as const;
export const versionBody = {
  type: 'object',
  properties: { version: versionProperty },
  required: ['version'],
  additionalProperties: false,
} as const;
export const draftParams = {
  type: 'object',
  properties: { id: term(200) },
  required: ['id'],
} as const;
const fields = { $ref: 'DraftFields#' };

export const draftSchema = {
  $id: 'ListingDraft',
  type: 'object',
  required: ['id', 'status', 'version', 'fields', 'messages', 'media'],
  properties: {
    id: text,
    status: enumString(['active', 'cancelled', 'published']),
    version: versionProperty,
    fields,
    listingId: text,
    messages: {
      type: 'array',
      items: {
        type: 'object',
        required: ['clientMessageId', 'fields'],
        properties: { clientMessageId: text, fields },
      },
    },
    media: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'status', 'imageUrl', 'thumbnailUrl'],
        properties: {
          id: text,
          status: enumString(['pending', 'ready']),
          imageUrl: text,
          thumbnailUrl: text,
        },
      },
    },
  },
} as const;

export const messageBody = {
  type: 'object',
  required: ['version', 'clientMessageId', 'fields'],
  properties: { version: versionProperty, clientMessageId: term(100), fields },
  additionalProperties: false,
} as const;

export const idResponse = (key: string) => ({
  type: 'object',
  required: [key],
  properties: { [key]: text },
});

export const draftResponse = {
  200: { $ref: 'ListingDraft#' },
  400: { $ref: 'ApiError#' },
  401: { $ref: 'ApiError#' },
  403: { $ref: 'ApiError#' },
  404: { $ref: 'ApiError#' },
  409: { $ref: 'ApiError#' },
};

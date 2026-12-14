import { UserRole, type PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { phoneSchema } from '../phone.js';
import { providers } from './oauth-providers.js';
import { profileBikeIcons, mapRegions } from './profile.js';
import { registerPasswordRoutes } from './password-routes.js';
import { DraftError } from '../drafts/access.js';
import { currentUser, devLoginAvailable, issueSession, logout, updateProfile } from './session.js';

const localAccounts = {
  'dev-a': { nickname: 'Райдер A', role: 'user' },
  'dev-b': { nickname: 'Райдер B', role: 'user' },
  'dev-admin': { nickname: 'Администратор', role: 'admin' },
} as const;

const text = { type: 'string' };
const contactNameSchema = { type: 'string', maxLength: 100, nullable: true } as const;
const icon = { type: 'string', enum: profileBikeIcons };
const profileSchema = {
  $id: 'SessionProfile',
  type: 'object',
  required: ['user', 'csrfToken'],
  properties: {
    user: {
      type: 'object',
      nullable: true,
      required: [
        'id',
        'nickname',
        'allowTelegram',
        'allowViber',
        'contactName',
        'phone',
        'email',
        'city',
        'bikeIcon',
        'mapRegion',
        'bikeType',
        'avatarUrl',
        'useAvatarOnMap',
        'allowMapMessages',
        'loginEmail',
        'role',
        'provider',
      ],
      properties: {
        avatarUrl: { type: 'string', nullable: true },
        allowMapMessages: { type: 'boolean' },
        useAvatarOnMap: { type: 'boolean' },
        loginEmail: { type: 'string', nullable: true },
        id: text,
        nickname: text,
        allowTelegram: { type: 'boolean' },
        allowViber: { type: 'boolean' },
        contactName: contactNameSchema,
        phone: phoneSchema,
        email: { type: 'string', nullable: true },
        city: text,
        bikeType: text,
        mapRegion: text,
        bikeIcon: icon,
        role: { type: 'string', enum: Object.values(UserRole) },
        provider: { type: 'string', enum: [...providers, 'dev', 'password'] },
      },
    },
    csrfToken: { type: 'string', nullable: true },
  },
};
const error = { $ref: 'ApiError#' };
const profile = { $ref: 'SessionProfile#' };

export function registerSessionRoutes(
  app: FastifyInstance,
  db: PrismaClient,
  options: { devLogin: boolean; providers: string[] },
) {
  app.addSchema(profileSchema);
  registerPasswordRoutes(app, db);
  app.decorate('localLoginEnabled', options.devLogin && process.env.NODE_ENV !== 'production');

  app.get(
    '/api/v1/auth/providers',
    {
      schema: {
        operationId: 'authProviders',
        response: {
          200: {
            type: 'object',
            required: ['providers', 'devLogin'],
            properties: {
              providers: { type: 'array', items: { type: 'string', enum: providers } },
              devLogin: { type: 'boolean' },
            },
          },
        },
      },
    },
    async (req) => ({ providers: options.providers, devLogin: devLoginAvailable(req) }),
  );

  app.get(
    '/api/v1/me',
    { schema: { operationId: 'getMe', response: { 200: profile } } },
    (req, reply) => currentUser(db, req, reply),
  );
  app.patch<{
    Body: {
      nickname?: string;
      allowTelegram?: boolean;
      allowViber?: boolean;
      contactName?: string | null;
      phone?: string | null;
      city?: string;
      bikeIcon?: string;
      mapRegion?: string;
      bikeType?: string;
      useAvatarOnMap?: boolean;
      allowMapMessages?: boolean;
    };
  }>(
    '/api/v1/me',
    {
      schema: {
        operationId: 'updateMe',
        body: {
          type: 'object',
          additionalProperties: false,
          minProperties: 1,
          propertyNames: {
            enum: [
              'nickname',
              'city',
              'phone',
              'allowTelegram',
              'allowViber',
              'contactName',
              'bikeIcon',
              'mapRegion',
              'bikeType',
              'useAvatarOnMap',
              'allowMapMessages',
            ],
          },
          properties: {
            nickname: { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' },
            allowMapMessages: { type: 'boolean' },
            useAvatarOnMap: { type: 'boolean' },
            phone: phoneSchema,
            allowTelegram: { type: 'boolean' },
            allowViber: { type: 'boolean' },
            contactName: contactNameSchema,
            city: { type: 'string', maxLength: 120 },
            bikeIcon: icon,
            mapRegion: { type: 'string', enum: ['', ...mapRegions] },
            bikeType: { type: 'string', maxLength: 80 },
          },
        },
        response: { 200: profile, 400: error, 401: error, 403: error },
      },
    },
    (req) => updateProfile(db, req, req.body),
  );

  app.post<{ Body: { persona: keyof typeof localAccounts } }>(
    '/api/v1/auth/dev',
    {
      schema: {
        operationId: 'devLogin',
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['persona'],
          properties: { persona: { type: 'string', enum: Object.keys(localAccounts) } },
        },
        response: { 200: profile, 400: error, 403: error, 404: error },
      },
    },
    async (req, reply) => {
      if (!devLoginAvailable(req)) throw new DraftError(404, 'NOT_FOUND', 'Route not found');
      const id = req.body.persona;
      await db.user.upsert({
        where: { id },
        create: { id, ...localAccounts[id] },
        update: {},
      });
      return issueSession(db, req, reply, id, 'dev');
    },
  );
  app.post(
    '/api/v1/auth/logout',
    {
      schema: {
        operationId: 'logout',
        response: { 204: { type: 'null' }, 401: error, 403: error },
      },
    },
    (req, reply) => logout(db, req, reply),
  );
}

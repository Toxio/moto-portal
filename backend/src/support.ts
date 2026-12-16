import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { sendMail } from './mail.js';
import { clientAddress, countAttempt } from './rate-limit.js';

export function registerSupport(app: FastifyInstance, db: PrismaClient) {
  const error = { $ref: 'ApiError#' };
  app.post<{ Body: { email: string; message: string } }>(
    '/api/v1/support',
    {
      bodyLimit: 32768,
      schema: {
        operationId: 'contactSupport',
        body: {
          type: 'object',
          required: ['email', 'message'],
          additionalProperties: false,
          properties: {
            email: {
              type: 'string',
              maxLength: 254,
              format: 'email',
              pattern: '^[^\\s@,;<>]+@[^\\s@,;<>]+\\.[^\\s@,;<>]+$',
            },
            message: { type: 'string', maxLength: 4000, pattern: '\\S' },
          },
        },
        response: { 204: { type: 'null' }, 400: error, 403: error, 429: error, 503: error },
      },
    },
    async (request, reply) => {
      const { email, message } = request.body;
      await db.passwordRateLimit.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await countAttempt(db, 'support-ip', clientAddress(request), 5);
      await sendMail({
        to: { name: 'La Moto Support', address: 'support@lamoto.com.ua' },
        replyTo: { name: '', address: email },
        subject: 'La Moto · Звернення #' + randomUUID().slice(0, 8),
        text: 'Контакт для відповіді: ' + email + '\n\n' + message.trim(),
      });
      return reply.code(204).send();
    },
  );
}

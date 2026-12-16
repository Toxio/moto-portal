import { createHash, randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { connectDatabase } from '../src/database.js';
import { DraftError } from '../src/drafts/access.js';
import * as mail from '../src/mail.js';

it.skipIf(!process.env.TEST_DATABASE_URL)(
  'accepts guest support requests, fixes the recipient and limits submissions',
  async () => {
    const db = connectDatabase(process.env.TEST_DATABASE_URL!);
    const app = await buildApp({ prisma: db.prisma, logger: false, checkDatabase: db.check });
    const remoteAddress = 'fd00::' + randomUUID().slice(0, 4);
    const sender = vi.spyOn(mail, 'sendMail').mockResolvedValue();
    const post = (payload: object, headers = {}) =>
      app.inject({ method: 'POST', url: '/api/v1/support', remoteAddress, payload, headers });
    const payload = { email: 'rider@example.com', message: '  Потрібна допомога  ' };
    try {
      expect((await post({ ...payload, email: 'invalid' })).statusCode).toBe(400);
      expect((await post({ ...payload, message: '   ' })).statusCode).toBe(400);
      expect((await post(payload, { origin: 'https://other.example' })).statusCode).toBe(403);
      expect(sender).not.toHaveBeenCalled();
      expect((await post({ ...payload, to: 'another@example.com' })).statusCode).toBe(204);
      expect(sender).toHaveBeenCalledWith(
        expect.objectContaining({
          to: { name: 'La Moto Support', address: 'support@lamoto.com.ua' },
          replyTo: { name: '', address: payload.email },
          text: expect.stringContaining(payload.message.trim()),
        }),
      );
      sender.mockRejectedValueOnce(new DraftError(503, 'MAIL_UNAVAILABLE', 'Unavailable'));
      expect((await post(payload)).statusCode).toBe(503);
      for (let i = 0; i < 3; i++) expect((await post(payload)).statusCode).toBe(204);
      expect((await post(payload)).statusCode).toBe(429);
      expect(sender).toHaveBeenCalledTimes(5);
    } finally {
      sender.mockRestore();
      await db.prisma.passwordRateLimit.deleteMany({
        where: {
          key: createHash('sha256')
            .update('support-ip:' + remoteAddress)
            .digest('hex'),
        },
      });
      await app.close();
      await db.prisma.$disconnect();
    }
  },
);

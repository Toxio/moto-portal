import nodemailer from 'nodemailer';
import { DraftError } from './drafts/access.js';

type OutgoingMail = {
  to: { name: string; address: string };
  replyTo?: { name: string; address: string };
  subject: string;
  text: string;
  html?: string;
};

export async function sendMail(message: OutgoingMail) {
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD, MAIL_FROM } = process.env;
  const port = Number(process.env.SMTP_PORT || 465);
  const unavailable = () =>
    new DraftError(503, 'MAIL_UNAVAILABLE', 'Не удалось отправить письмо. Попробуйте позже.');
  if (
    !SMTP_HOST ||
    !SMTP_USER ||
    !SMTP_PASSWORD ||
    !MAIL_FROM ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw unavailable();

  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
  });
  try {
    await transport.sendMail({
      from: MAIL_FROM,
      ...message,
    });
  } catch {
    throw unavailable();
  }
}

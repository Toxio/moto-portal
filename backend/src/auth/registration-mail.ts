import nodemailer from 'nodemailer';
import { DraftError } from '../drafts/access.js';

export async function sendRegistrationCode(email: string, code: string, russian: boolean) {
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
  const text = russian
    ? 'Код регистрации в La Moto: ' +
      code +
      '. Он действует 10 минут. Если вы не запрашивали код, проигнорируйте это письмо.'
    : 'Код реєстрації в La Moto: ' +
      code +
      '. Він діє 10 хвилин. Якщо ви не запитували код, проігноруйте цей лист.';
  try {
    await transport.sendMail({
      from: MAIL_FROM,
      to: { name: '', address: email },
      subject: russian
        ? 'Подтверждение регистрации в La Moto'
        : 'Підтвердження реєстрації в La Moto',
      text,
    });
  } catch {
    throw unavailable();
  }
}

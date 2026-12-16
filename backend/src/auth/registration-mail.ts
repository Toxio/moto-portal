import nodemailer from 'nodemailer';
import { DraftError } from '../drafts/access.js';

export function registrationEmail(code: string, russian: boolean) {
  if (!/^[0-9]{6}$/.test(code)) throw new Error('Expected a six-digit registration code');
  const copy = russian
    ? {
        subject: 'Подтверждение регистрации в La Moto',
        heading: 'Подтвердите почту',
        instruction: 'Скопируйте код и введите его на странице регистрации La Moto.',
        expires: 'Код действует 10 минут.',
        footer: 'Если вы не регистрировались в La Moto, просто пропустите это письмо.',
      }
    : {
        subject: 'Підтвердження реєстрації в La Moto',
        heading: 'Підтвердьте пошту',
        instruction: 'Скопіюйте код і введіть його на сторінці реєстрації La Moto.',
        expires: 'Код дійсний 10 хвилин.',
        footer: 'Якщо ви не реєструвалися в La Moto, просто проігноруйте цей лист.',
      };

  // Keep the digits in one text node so copying never includes visual spacing.
  const html = `<!doctype html>
<html lang="${russian ? 'ru' : 'uk'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${copy.subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f2f2f3;font-family:Arial,Helvetica,sans-serif;color:#19191c">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${copy.expires}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f2f2f3">
    <tr><td align="center" style="padding:28px 12px">
      <!--[if mso]><table role="presentation" width="480" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:480px;border:1px solid #dedee1;border-radius:16px;border-spacing:0">
        <tr><td bgcolor="#171719" style="padding:16px 24px;border-radius:15px 15px 0 0;border-bottom:3px solid #dc2626">
          <img src="https://www.lamoto.com.ua/la-moto-mail-logo.png" alt="La Moto" width="123" height="42" style="display:block;border:0;color:#ffffff;font:700 22px Arial,sans-serif">
        </td></tr>
        <tr><td style="padding:28px 24px 24px">
          <h1 style="margin:0 0 10px;font-size:26px;line-height:32px;color:#19191c">${copy.heading}</h1>
          <p style="margin:0 0 20px;font-size:16px;line-height:24px;color:#494951">${copy.instruction}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td align="center" bgcolor="#f5f5f6" style="border:1px solid #dedee1;border-radius:10px;padding:16px 4px">
              <span dir="ltr" style="display:inline-block;font:700 40px/48px 'Courier New',monospace;letter-spacing:4px;color:#19191c;white-space:nowrap;user-select:all;-webkit-user-select:all">${code}</span>
            </td></tr>
          </table>
          <p style="margin:12px 0 0;text-align:center;font-size:14px;line-height:20px;color:#55555d">${copy.expires}</p>
        </td></tr>
        <tr><td style="padding:16px 24px;border-top:1px solid #e6e6e8;font-size:13px;line-height:20px;color:#616169">${copy.footer}</td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
  return {
    subject: copy.subject,
    text: [copy.heading, copy.instruction, code, copy.expires, copy.footer].join('\n\n'),
    html,
  };
}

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
  try {
    await transport.sendMail({
      from: MAIL_FROM,
      to: { name: '', address: email },
      ...registrationEmail(code, russian),
    });
  } catch {
    throw unavailable();
  }
}

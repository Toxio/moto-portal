import { DraftError } from './drafts/access.js';

const kyivDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

async function fetchRates(day: string) {
  const response = await fetch(
    'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?date=' +
      day.replaceAll('-', '') +
      '&json',
    { signal: AbortSignal.timeout(5000) },
  );
  if (!response.ok) throw new Error('NBU unavailable');
  const rows = (await response.json()) as { cc: string; rate: number; exchangedate: string }[];
  const date = day.split('-').reverse().join('.');
  function rate(code: string) {
    const value = rows.find((row) => row.cc === code && row.exchangedate === date)?.rate;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
      throw new Error('Invalid NBU rate');
    return value;
  }
  return { UAH: 1, USD: rate('USD'), EUR: rate('EUR') };
}

let cached: { day: string; rates: ReturnType<typeof fetchRates> } | undefined;

export function exchangeRates() {
  const day = kyivDate.format(new Date());
  if (cached?.day !== day) {
    cached = {
      day,
      rates: fetchRates(day).catch(() => {
        if (cached?.day === day) cached = undefined;
        throw new DraftError(503, 'EXCHANGE_RATES_UNAVAILABLE', 'Курс НБУ временно недоступен.');
      }),
    };
  }
  return cached.rates;
}

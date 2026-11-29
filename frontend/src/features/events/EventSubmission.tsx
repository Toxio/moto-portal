import { Select } from '@/components/ui/Select';
import { eventInstant } from './event-time';
import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError, requestJson } from '@/lib/api';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';

function MySubmissions({ version }: { version: number }) {
  const { data, error, retry } = useApiGet('/api/v1/me/event-submissions', 'v=' + version);
  if (error) return <RequestError message="Не удалось загрузить заявки." retry={retry} />;
  if (!data?.items.length) return null;
  return (
    <div className="mt-5">
      <h3 className="font-semibold">Мои заявки</h3>
      <ul>
        {data.items.map((e) => (
          <li className="border-b border-white/10 py-2" key={e.id}>
            {e.title} ·{' '}
            {e.state === 'pending'
              ? 'На рассмотрении'
              : e.state === 'approved'
                ? 'Опубликовано'
                : 'Отклонено'}{' '}
            {e.reason}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function EventSubmission() {
  const { user, openAuthModal } = useAuth();
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [version, setVersion] = useState(0);
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [zone, setZone] = useState(localZone);
  const zones = useMemo(
    () =>
      Array.from(new Set([localZone, 'Europe/Kyiv', ...Intl.supportedValuesOf('timeZone')])).map(
        (z) => ({ value: z, label: z }),
      ),
    [localZone],
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      f = new FormData(form),
      v = (k: string) => String(f.get(k) ?? '').trim();
    const date = eventInstant(v('date'), zone),
      end = eventInstant(v('endDate'), zone);
    if (!date || !end) {
      setNotice('Это время недоступно в выбранном часовом поясе. Измените время.');
      return;
    }
    if (!(end > date)) {
      setNotice('Окончание должно быть позже начала.');
      return;
    }
    const gallery = v('gallery').split(/\s+/).filter(Boolean);
    if (
      gallery.length > 12 ||
      gallery.some((link) => !URL.canParse(link) || new URL(link).protocol !== 'https:')
    ) {
      setNotice('Укажите до 12 полных HTTPS-ссылок на фотографии.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      await requestJson('/api/v1/event-submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: v('title'),
          description: v('description'),
          city: v('city'),
          location: v('location'),
          date: date.toISOString(),
          endDate: end.toISOString(),
          timezone: zone,
          ...(v('sourceUrl') && { sourceUrl: v('sourceUrl') }),
          ...(v('imageUrl') && { imageUrl: v('imageUrl') }),
          gallery,
        }),
      });
      form.reset();
      setVersion((n) => n + 1);
      setNotice('Заявка отправлена на рассмотрение.');
    } catch (e) {
      setNotice(
        e instanceof ApiError && e.status === 400
          ? 'Проверьте даты, длину полей и HTTPS-ссылки.'
          : 'Не удалось отправить заявку. Попробуйте ещё раз.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="glass-panel my-5 rounded-xl p-4">
      <summary className="cursor-pointer font-medium">Предложить событие</summary>
      {user ? (
        <>
          <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
            {(
              [
                ['title', 'Название', 160],
                ['city', 'Город', 100],
                ['location', 'Место встречи', 200],
              ] as const
            ).map(([name, label, max]) => (
              <label key={name}>
                {label}
                <Input
                  name={name}
                  maxLength={max}
                  defaultValue={name === 'city' ? user.city : ''}
                  required
                />
              </label>
            ))}
            <label className="sm:col-span-2">
              Описание
              <textarea
                required
                maxLength={4000}
                name="description"
                className="bg-secondary block w-full rounded-lg p-3"
              />
            </label>
            <div className="sm:col-span-2">
              <p>Часовой пояс события</p>
              <Select
                aria-label="Часовой пояс события"
                value={zone}
                onChange={setZone}
                options={zones}
              />
            </div>
            {['date', 'endDate'].map((name, i) => (
              <label key={name}>
                {i ? 'Окончание' : 'Начало'}
                <Input type="datetime-local" name={name} required />
              </label>
            ))}
            <details className="rounded-lg border border-white/10 p-3 sm:col-span-2">
              <summary className="cursor-pointer text-zinc-300">
                Фото и ссылка на организатора
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {['sourceUrl', 'imageUrl'].map((name, i) => (
                  <label key={name}>
                    {i ? 'Ссылка на обложку' : 'Сайт организатора'}
                    <Input name={name} type="url" pattern="https://.*" placeholder="https://" />
                  </label>
                ))}
                <label className="sm:col-span-2">
                  Галерея · до 12 HTTPS-ссылок, по одной на строку
                  <textarea name="gallery" className="bg-secondary block w-full rounded-lg p-3" />
                </label>
              </div>
            </details>
            <Button disabled={busy} className="justify-self-start">
              {busy ? 'Отправляем…' : 'Отправить на рассмотрение'}
            </Button>
          </form>
          <p role="status">{notice}</p>
          <MySubmissions key={user.id} version={version} />
        </>
      ) : (
        <Button onClick={openAuthModal}>Войти и предложить событие</Button>
      )}
    </details>
  );
}

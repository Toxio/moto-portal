import { t } from '@/lib/language';
import { Disclosure } from '@/components/ui/Disclosure';
import { EventPhotoPicker, type EventPhotoFile } from './EventPhotoPicker';
import { Select } from '@/components/ui/Select';
import { eventInstant, resolveEventZone } from './event-time';
import { useMemo, useState, useRef, useEffect, type FormEvent } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError, requestJson, requestApi } from '@/lib/api';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';

function MySubmissions({ version }: { version: number }) {
  const { data, error, retry } = useApiGet('/api/v1/me/event-submissions', 'v=' + version);
  if (error) return <RequestError message={t('Не удалось загрузить заявки.')} retry={retry} />;
  if (!data?.items.length) return null;
  return (
    <div className="mt-5">
      <h3 className="font-semibold">{t('Мои заявки')}</h3>
      <ul>
        {data.items.map((e) => (
          <li className="border-b border-white/10 py-2" key={e.id}>
            {e.title} ·{' '}
            {e.state === 'pending'
              ? t('На рассмотрении')
              : e.state === 'approved'
                ? t('Опубликовано')
                : t('Отклонено')}{' '}
            {e.reason}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function EventSubmission() {
  const { user } = useAuth();
  return <SubmissionForm key={user?.id ?? 'guest'} />;
}
function SubmissionForm() {
  const { user, openAuthModal } = useAuth();
  const [photos, setPhotos] = useState<EventPhotoFile[]>([]);
  const [preparing, setPreparing] = useState(false),
    [coverLink, setCoverLink] = useState('');
  const [progress, setProgress] = useState('');
  const attempt = useRef<AbortController | null>(null);
  const submissionId = useRef<string | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);

  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [version, setVersion] = useState(0);
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const localZone = deviceZone === 'Europe/Kiev' ? 'Europe/Kyiv' : deviceZone;
  const [zone, setZone] = useState(localZone);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  // These inputs contain local calendar values. UTC arithmetic advances a wall-clock minute.
  const startMillis = Date.parse(startTime + 'Z');
  const earliestEnd = Number.isFinite(startMillis)
    ? new Date(startMillis + 60_000).toISOString().slice(0, 16)
    : undefined;
  const endBeforeMinimum = Boolean(endTime && earliestEnd && endTime < earliestEnd);
  const zones = useMemo(
    () =>
      Array.from(
        new Set([
          localZone,
          ...(resolveEventZone('Europe/Kyiv') ? ['Europe/Kyiv'] : []),
          'UTC',
          ...(Intl.supportedValuesOf?.('timeZone') ?? []),
        ]),
      )
        .filter((z) => z !== 'Europe/Kiev')
        .map((z) => ({ value: z, label: z })),
    [localZone],
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preparing || attempt.current) return;
    const form = event.currentTarget,
      f = new FormData(form),
      v = (k: string) => String(f.get(k) ?? '').trim();
    const date = eventInstant(v('date'), zone),
      end = eventInstant(v('endDate'), zone);
    if (!date || !end) {
      setNotice(t('Это время недоступно в выбранном часовом поясе. Измените время.'));
      return;
    }
    if (!(end > date)) {
      setNotice(t('Окончание должно быть позже начала.'));
      return;
    }
    const gallery = v('gallery').split(/\s+/).filter(Boolean);
    if (
      gallery.length + Math.max(0, photos.length - (coverLink.trim() ? 0 : 1)) > 12 ||
      gallery.some((link) => !URL.canParse(link) || new URL(link).protocol !== 'https:')
    ) {
      setNotice(t('В галерее может быть до 12 фотографий, включая файлы и HTTPS-ссылки.'));
      return;
    }
    const controller = new AbortController();
    attempt.current = controller;
    submissionId.current ??= crypto.randomUUID();
    setBusy(true);
    setNotice('');
    try {
      for (const [index, photo] of photos.entries()) {
        setProgress(t('Загружаем фото ') + (index + 1) + t(' из ') + photos.length + '…');
        await requestApi('/api/v1/event-photos/' + photo.id, {
          method: 'PUT',
          signal: controller.signal,
          headers: { 'Content-Type': photo.body.type },
          body: photo.body,
        });
      }
      setProgress(t('Отправляем заявку…'));
      await requestJson('/api/v1/event-submissions', {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId: submissionId.current,
          photoIds: photos.map((p) => p.id),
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
      setStartTime('');
      setEndTime('');
      setPhotos([]);
      setCoverLink('');
      submissionId.current = null;
      setVersion((n) => n + 1);
      setNotice(t('Заявка отправлена на рассмотрение.'));
    } catch (e) {
      if (controller.signal.aborted) return;
      setNotice(
        e instanceof ApiError && e.status === 400
          ? e.code === 'INVALID_INPUT' || e.code === 'INVALID_PHOTO'
            ? e.message
            : t('Проверьте даты, длину полей и HTTPS-ссылки.')
          : e instanceof ApiError && [413, 415, 507].includes(e.status)
            ? e.message
            : t('Не удалось отправить заявку. Попробуйте ещё раз.'),
      );
    } finally {
      attempt.current = null;
      setProgress('');
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={t('Заявка на событие')}
      className="mx-auto my-6 max-w-3xl rounded-xl border border-white/10 bg-zinc-900 p-4 sm:p-7"
    >
      <h2 className="mb-4 border-b border-white/10 pb-4 text-2xl font-semibold">
        {t('Заявка на событие')}
      </h2>
      {user ? (
        <>
          <form onSubmit={submit}>
            <fieldset
              disabled={busy}
              className="mt-4 grid min-w-0 gap-x-4 gap-y-5 text-sm sm:grid-cols-2 [&_label>input]:mt-1.5 [&_label>textarea]:mt-1.5"
            >
              {(
                [
                  ['title', t('Название'), 160],
                  ['city', t('Город'), 100],
                  ['location', t('Место встречи'), 200],
                ] as const
              ).map(([name, label, max]) => (
                <label key={name} className={name === 'title' ? 'sm:col-span-2' : undefined}>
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
                {t('Описание')}
                <textarea
                  required
                  maxLength={4000}
                  rows={3}
                  name="description"
                  className="bg-secondary block w-full rounded-lg p-3"
                />
              </label>
              <div className="sm:col-span-2">
                <p>{t('Часовой пояс события')}</p>
                <Select
                  aria-label={t('Часовой пояс события')}
                  value={zone}
                  onChange={setZone}
                  options={zones}
                />
              </div>
              <label>
                {t('Начало')}
                <Input
                  type="datetime-local"
                  name="date"
                  required
                  value={startTime}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStartTime(next);
                    if (!next || endTime <= next) setEndTime('');
                  }}
                />
              </label>
              <label>
                {t('Окончание')}
                <Input
                  type="datetime-local"
                  name="endDate"
                  required
                  disabled={!earliestEnd}
                  min={earliestEnd}
                  aria-invalid={endBeforeMinimum || undefined}
                  aria-describedby={endBeforeMinimum ? 'event-end-error' : undefined}
                  className={endBeforeMinimum ? 'border-red-400' : undefined}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
                {endBeforeMinimum && (
                  <span
                    id="event-end-error"
                    role="alert"
                    className="mt-1 block text-sm text-red-300"
                  >
                    {t('Укажите дату и время окончания позже начала события.')}
                  </span>
                )}
              </label>
              <EventPhotoPicker
                photos={photos}
                onChange={setPhotos}
                preparing={preparing}
                setPreparing={setPreparing}
                linkedCover={Boolean(coverLink.trim())}
              />
              <Disclosure
                title={t('Добавить ссылки на фото или сайт организатора')}
                className="sm:col-span-2"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  {['sourceUrl', 'imageUrl'].map((name, i) => (
                    <label key={name} className={name === 'title' ? 'sm:col-span-2' : undefined}>
                      {i ? t('Ссылка на обложку') : t('Сайт организатора')}
                      <Input
                        name={name}
                        {...(name === 'imageUrl' && {
                          value: coverLink,
                          onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                            setCoverLink(e.target.value),
                        })}
                        type="url"
                        pattern="https://.*"
                        placeholder="https://"
                      />
                    </label>
                  ))}
                  <label className="sm:col-span-2">
                    {t('Галерея · до 12 HTTPS-ссылок, по одной на строку')}
                    <textarea name="gallery" className="bg-secondary block w-full rounded-lg p-3" />
                  </label>
                </div>
              </Disclosure>
              <Button disabled={busy || preparing} className="justify-self-start">
                {busy ? progress : t('Отправить на рассмотрение')}
              </Button>
            </fieldset>
          </form>
          <p role="status">{notice}</p>
          <MySubmissions key={user.id} version={version} />
        </>
      ) : (
        <Button onClick={openAuthModal}>{t('Войти и предложить событие')}</Button>
      )}
    </section>
  );
}

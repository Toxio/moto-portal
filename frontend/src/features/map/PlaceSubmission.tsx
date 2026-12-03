import { useRef, useState, type FormEvent } from 'react';
import { CircleMarker, useMapEvents } from 'react-leaflet';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Disclosure } from '@/components/ui/Disclosure';
import { RequestError } from '@/components/ui/RequestError';
import { useAuth, type Account } from '@/features/auth/AuthContext';
import { useApiGet } from '@/hooks/useApiGet';
import { uploadBody, isPhonePhoto } from '@/lib/photoUpload';
import { ApiError, requestApi } from '@/lib/api';
import { getLanguage, t } from '@/lib/language';
import { MapFrame } from './MapFrame';
import { placeOptions, type PlaceType } from './placeCategories';
import { getSharingRegions, profileMapRegion } from './mapDefaults';
import { getRegionCenter } from './mapUtils';

const path = '/api/v1/me/map-places';
const states = { pending: 'На рассмотрении', approved: 'Опубликовано', rejected: 'Отклонено' };
function PickLocation({ pick }: { pick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: ({ latlng }) => pick(latlng.lat, latlng.lng) });
  return null;
}
function PlaceForm({ user, open, types }: { user: Account; open: boolean; types: PlaceType[] }) {
  const [primary] = useState(getLanguage);
  const primaryUk = primary === 'uk';
  const suffix = primaryUk ? 'Uk' : '';
  const second = primaryUk ? '' : 'Uk';
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ file: File; id: string } | null>(null);
  const [region, setRegion] = useState(profileMapRegion(user));
  const [selection, setKind] = useState('workshop');
  const kind = types.some((type) => type.value === selection) ? selection : (types[0]?.value ?? '');
  const [lat, setLat] = useState(''),
    [lng, setLng] = useState('');
  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState(false);
  const mine = useApiGet(path, '', undefined, open);
  const pointValid =
    lat !== '' && lng !== '' && Math.abs(Number(lat)) <= 85 && Math.abs(Number(lng)) <= 180;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !pointValid || !kind) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setSuccess(false);
    if (
      file &&
      (!file.file.size ||
        file.file.size > 8 * 1024 * 1024 ||
        !(
          ['image/jpeg', 'image/png', 'image/webp'].includes(file.file.type) ||
          isPhonePhoto(file.file)
        ))
    ) {
      setError(t('Выберите фото JPEG, PNG, WebP или HEIC до 8 МБ.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (file) {
        const body = await uploadBody(file.file);
        await requestApi('/api/v1/event-photos/' + file.id, {
          method: 'PUT',
          headers: { 'Content-Type': body.type },
          body,
        });
      }
      await requestApi(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...fields,
          title: String(fields.title || '').trim() || String(fields.titleUk || '').trim(),
          address: String(fields.address || '').trim() || String(fields.addressUk || '').trim(),
          description:
            String(fields.description || '').trim() || String(fields.descriptionUk || '').trim(),
          photoId: file?.id,
          region,
          kind,
          lat: Number(lat),
          lng: Number(lng),
          requestKey,
        }),
      });
      form.reset();
      setFile(null);
      setLat('');
      setLng('');
      setKey(crypto.randomUUID());
      setSuccess(true);
      mine.retry();
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : t('Не удалось отправить заявку. Попробуйте ещё раз.'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="max-w-3xl space-y-5">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-zinc-300">
          {t(
            'Место появится после проверки. Размещение магазина платное. Администратор согласует с вами условия и оплату по почте.',
          )}
        </p>
        <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-sm">{t('Тип места')}</p>
            <Select
              aria-label={t('Тип места')}
              options={placeOptions(types)}
              value={kind}
              onChange={setKind}
            />
          </div>
          <label className="text-sm">
            {t('Название')} ({primaryUk ? 'УКР' : 'РУС'})
            <Input name={'title' + suffix} required maxLength={120} pattern=".*\S.*" />
          </label>
          <div>
            <p className="mb-1 text-sm">{t('Регион')}</p>
            <Select
              aria-label={t('Регион')}
              value={region}
              options={getSharingRegions()}
              onChange={(value) => {
                setRegion(value);
                setLat('');
                setLng('');
              }}
            />
          </div>
          <label className="text-sm">
            {t('Адрес')} ({primaryUk ? 'УКР' : 'РУС'})
            <Input name={'address' + suffix} required maxLength={240} pattern=".*\S.*" />
          </label>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm">
              {t('Нажмите на карту в нужном месте или введите координаты.')}
            </p>
            {open && (
              <MapFrame key={region} center={getRegionCenter(region)} height={260}>
                <PickLocation
                  pick={(y, x) => {
                    setLat(y.toFixed(6));
                    setLng(x.toFixed(6));
                  }}
                />
                {pointValid && (
                  <CircleMarker
                    center={[Number(lat), Number(lng)]}
                    radius={8}
                    pathOptions={{ color: '#fff', fillColor: '#dc2626', fillOpacity: 1 }}
                  />
                )}
              </MapFrame>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">
                {t('Широта')}
                <Input
                  type="number"
                  step="any"
                  min="-85"
                  max="85"
                  required
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
              </label>
              <label className="text-sm">
                {t('Долгота')}
                <Input
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  required
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </label>
            </div>
          </div>
          <label className="text-sm sm:col-span-2">
            {t('Описание (необязательно)')} ({primaryUk ? 'УКР' : 'РУС'})
            <textarea
              className="bg-secondary/50 focus:border-accent block w-full rounded-lg border border-white/10 px-4 py-2"
              name={'description' + suffix}
              rows={2}
              maxLength={1200}
            />
          </label>
          <details className="sm:col-span-2">
            <summary className="cursor-pointer text-sm">
              {t('Добавить перевод')} ({primaryUk ? 'РУС' : 'УКР'})
            </summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                {t('Название')} ({primaryUk ? 'РУС' : 'УКР'})
                <Input name={'title' + second} maxLength={120} />
              </label>
              <label className="text-sm">
                {t('Адрес')} ({primaryUk ? 'РУС' : 'УКР'})
                <Input name={'address' + second} maxLength={240} />
              </label>
              <label className="text-sm sm:col-span-2">
                {t('Описание (необязательно)')} ({primaryUk ? 'РУС' : 'УКР'})
                <textarea
                  className="bg-secondary/50 block w-full rounded-lg border border-white/10 px-4 py-2"
                  name={'description' + second}
                  rows={2}
                  maxLength={1200}
                />
              </label>
            </div>
          </details>
          <label className="text-sm">
            {t('Сайт (необязательно)')}
            <Input name="website" type="url" maxLength={2048} placeholder="https://" />
          </label>
          <div className="text-sm">
            <label>
              {t('Фото места (необязательно)')}
              <input
                className="mt-1 block w-full text-sm"
                ref={picker}
                type="file"
                accept="image/jpeg,image/png,image/webp,.heic,.heif"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setFile(f ? { file: f, id: crypto.randomUUID() } : null);
                }}
              />
            </label>
            {file && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setFile(null);
                    if (picker.current) picker.current.value = '';
                  }}
                >
                  {t('Убрать')}
                </button>
              </div>
            )}
          </div>
          <label className="text-sm sm:col-span-2">
            {t('Email для согласования')}
            <Input
              type="email"
              name="contactEmail"
              required
              maxLength={254}
              defaultValue={user.email || user.loginEmail || ''}
            />
            <span className="text-xs text-zinc-400">{t('Виден только администрации.')}</span>
          </label>
        </fieldset>
        <Button disabled={busy || !kind}>{t(busy ? 'Отправляем…' : 'Отправить заявку')}</Button>
        {success && <p role="status">{t('Заявка отправлена на рассмотрение.')}</p>}
        {error && (
          <p role="alert" className="text-red-300">
            {t(error)}
          </p>
        )}
      </form>
      {mine.error && (
        <RequestError message={t('Не удалось загрузить заявки.')} retry={mine.retry} />
      )}
      {!!mine.data?.items.length && (
        <section className="border-t border-white/10 pt-3">
          <h3 className="font-semibold">{t('Мои заявки')}</h3>
          <ul className="divide-y divide-white/10">
            {mine.data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-x-4 py-2 text-sm">
                <strong className="wrap-anywhere">{item.title}</strong>
                <span>{t(states[item.state])}</span>
                {item.reason && <span className="w-full text-zinc-400">{item.reason}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
export function PlaceSubmission({ types }: { types: PlaceType[] }) {
  const { user, openAuthModal, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  return (
    <Disclosure
      title={t('Добавить место на карту')}
      className="w-fit max-w-full text-sm open:w-full open:max-w-3xl"
      onToggle={(next) => {
        setOpen(next);
        if (next) setOpened(true);
      }}
    >
      {user ? (
        opened && <PlaceForm key={user.id} user={user} open={open} types={types} />
      ) : (
        <Button disabled={loading} onClick={openAuthModal}>
          {t('Войти и предложить место')}
        </Button>
      )}
    </Disclosure>
  );
}

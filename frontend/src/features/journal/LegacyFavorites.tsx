import { t } from '@/lib/language';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { requestApi, type ResponseBody } from '@/lib/api';
import { getFromStorage, setToStorage } from '@/lib/utils';

// Older clients saved only these six encyclopedia IDs on the device.
const legacyModels: Record<string, [string, string, number]> = {
  m1: ['Harley-Davidson', 'Fat Boy', 2024],
  m2: ['Yamaha', 'YZF-R1', 2024],
  m3: ['Honda', 'Africa Twin', 2024],
  m4: ['BMW', 'R nineT', 2023],
  m5: ['Indian', 'Scout', 2023],
  m6: ['Kawasaki', 'Versys 1000', 2024],
};
const storageKey = 'la-moto-favorites';
export function LegacyFavorites({
  models,
  onImported,
}: {
  models: ResponseBody<'/api/v1/journal/models'>['items'];
  onImported: () => void;
}) {
  const [stored, setStored] = useState(() => {
    const value = getFromStorage<unknown>(storageKey, []);
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const matches = stored.flatMap((old) => {
    const model = models.find(
      (m) =>
        m.id === old ||
        (legacyModels[old]?.[0] === m.brand &&
          legacyModels[old]?.[1] === m.model &&
          legacyModels[old]?.[2] === m.year),
    );
    return model ? [{ old, id: model.id }] : [];
  });
  if (!matches.length) return null;
  function dismiss() {
    const rest = stored.filter((key) => !matches.some((m) => m.old === key));
    setToStorage(storageKey, rest);
    setStored(rest);
  }
  async function transfer() {
    setBusy(true);
    setError(false);
    try {
      for (const { id } of matches)
        await requestApi('/api/v1/me/favorites/models/' + encodeURIComponent(id), {
          method: 'PUT',
        });
      dismiss();
      onImported();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <aside className="glass-panel mb-4 rounded-xl p-4">
      <p>
        {t('На этом устройстве есть сохранённые модели (')}
        {matches.length}
        {t('). Перенести их в ваш профиль?')}
      </p>
      <div className="mt-2 flex gap-2">
        <Button disabled={busy} onClick={transfer}>
          Перенести
        </Button>
        <Button variant="ghost" disabled={busy} onClick={dismiss}>
          {t('Пропустить')}
        </Button>
      </div>
      {error && <p role="alert">{t('Не удалось завершить перенос. Попробуйте ещё раз.')}</p>}
    </aside>
  );
}

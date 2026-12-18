import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { requestJson } from '@/lib/api';
import { useApiGet } from '@/hooks/useApiGet';
import { t } from '@/lib/language';
import type { DraftAnswer, ListingDraft } from './listingDraft';
import type { operations } from '@/generated/api';
import { gearKinds, kindFrom } from './gearOptions';
import { fieldLabels } from './listingDraft';

function post<T>(url: string, body: unknown, signal?: AbortSignal) {
  return requestJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
}

export function SearchInterpretation({ catalogQuery }: { catalogQuery: string }) {
  const params = new URLSearchParams(catalogQuery);
  if ((params.has('minPrice') || params.has('maxPrice')) && !params.has('currency'))
    return (
      <div>
        <p>{t('В какой валюте указан бюджет?')}</p>
        <div className="my-3 flex gap-4">
          {['UAH', 'USD', 'EUR'].map((currency) => {
            const next = new URLSearchParams(params);
            next.set('currency', currency);
            return (
              <Link key={currency} className="text-accent" to={'/listings?' + next}>
                {currency}
              </Link>
            );
          })}
        </div>
      </div>
    );
  return <Navigate replace to={'/listings?' + params} />;
}

type Suggestions =
  operations['suggestDraftFields']['responses'][200]['content']['application/json'];
type SuggestionKey = keyof Suggestions;
function currentValue(draft: ListingDraft, key: SuggestionKey) {
  if (key === 'engine' || key === 'transmission' || key === 'drive')
    return draft.fields.motorcycle?.[key];
  return draft.fields[key];
}

export function DraftAi({
  draft,
  disabled,
  onApply,
}: {
  draft: ListingDraft;
  disabled: boolean;
  onApply: (fields: DraftAnswer) => void;
}) {
  const types = useApiGet(
    '/api/v1/motorcycle-types',
    '',
    undefined,
    draft.fields.type === 'motorcycle',
  );
  const parts = useApiGet('/api/v1/parts', '', undefined, draft.fields.type === 'part');
  const gear = useApiGet('/api/v1/gear-dictionaries', '', undefined, draft.fields.type === 'gear');
  function label(key: SuggestionKey, value: string | number) {
    if (key === 'category')
      return types.data?.items.find((c) => c.id === value)?.label ?? String(value);
    if (key === 'partId')
      return parts.data?.items.find((p) => p.id === value)?.name ?? String(value);
    if (key === 'gearMaterial')
      return gear.data?.materials.find((m) => m.id === value)?.name ?? String(value);
    const kind = key === 'gearKind' && kindFrom(String(value));
    if (kind) return t(gearKinds[kind].label);
    return key === 'drive' || key === 'transmission' ? t(String(value)) : String(value);
  }
  const cover = draft.media[0]?.status === 'ready' ? draft.media[0] : undefined;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestions>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<SuggestionKey[]>([]);
  const [reviewVersion, setReviewVersion] = useState<number>();
  const keys = Object.keys(suggestions ?? {}) as SuggestionKey[];
  const active = reviewVersion === draft.version ? selected : [];
  function apply() {
    if (!suggestions) return;
    const picked: Suggestions = Object.fromEntries(active.map((k) => [k, suggestions[k]]));
    const { engine, transmission, drive, ...fields } = picked;
    const details = {
      ...(engine && { engine }),
      ...(transmission && { transmission }),
      ...(drive && { drive }),
    };
    onApply(
      Object.keys(details).length
        ? { ...fields, motorcycle: { ...draft.fields.motorcycle, ...details } }
        : fields,
    );
  }
  async function generate() {
    setBusy(true);
    setError('');
    setSuggestions(undefined);
    try {
      const result = await post<Suggestions>(
        '/api/v1/listing-drafts/' + encodeURIComponent(draft.id) + '/ai-suggestions',
        { text, version: draft.version, photoId: cover?.id },
      );
      const received = Object.keys(result) as SuggestionKey[];
      if (!received.length) throw Error();
      const different = received.filter((k) => result[k] !== currentValue(draft, k));
      if (different.includes('price') || different.includes('currency')) {
        for (const k of ['price', 'currency'] as const)
          if (result[k] !== undefined && !different.includes(k)) different.push(k);
      }
      setReviewVersion(draft.version);
      setSelected(different);
      setSuggestions(result);
    } catch {
      setError(t('Не удалось предложить поля. Можно продолжить вручную.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-lg border border-white/15 p-4">
      <h3 className="font-semibold">{t('Подсказки для объявления')}</h3>
      <fieldset disabled={disabled || busy} className="mt-3 space-y-3">
        <label className="block">
          {t('Заметки о товаре (необязательно)')}
          <textarea
            maxLength={1200}
            className="mt-2 block w-full rounded-md bg-black/30 p-3"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSuggestions(undefined);
              setError('');
            }}
          />
        </label>
        <Button
          type="button"
          variant="secondary"
          disabled={!text.trim() && !cover}
          onClick={generate}
        >
          {busy
            ? t('Обрабатываем…')
            : cover
              ? t('Заполнить по фото обложки')
              : t('Заполнить по заметкам')}
        </Button>
        {error && <p role="status">{error}</p>}
        {suggestions && (
          <>
            <div className="space-y-2">
              {keys.map((k) => {
                const v = suggestions[k]!;
                const old = currentValue(draft, k);
                const group: SuggestionKey[] =
                  k === 'price' || k === 'currency'
                    ? keys.filter((key) => key === 'price' || key === 'currency')
                    : [k];
                const saved = group.every((key) => currentValue(draft, key) === suggestions[key]);
                return (
                  <label key={k} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={saved || active.includes(k)}
                      disabled={saved}
                      onChange={(e) => {
                        setReviewVersion(draft.version);
                        setSelected(
                          e.target.checked
                            ? [...new Set([...active, ...group])]
                            : active.filter((key) => !group.includes(key)),
                        );
                      }}
                    />
                    <span>
                      {t(fieldLabels[k] ?? k)} ·{' '}
                      {old != null && old !== v && <del>{label(k, old)} </del>}
                      {label(k, v)} {saved && <small>({t('Сохранено')})</small>}
                    </span>
                  </label>
                );
              })}
            </div>
            <Button type="button" disabled={!active.length} onClick={apply}>
              {t('Применить выбранное')}
            </Button>
          </>
        )}
      </fieldset>
    </section>
  );
}

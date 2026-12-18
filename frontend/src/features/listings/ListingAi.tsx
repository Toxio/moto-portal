import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { requestJson } from '@/lib/api';
import { useApiGet } from '@/hooks/useApiGet';
import { t } from '@/lib/language';
import type { DraftAnswer, ListingDraft } from './listingDraft';
import { fieldLabels } from './listingDraft';

function post<T>(url: string, body: unknown, signal?: AbortSignal) {
  return requestJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
}

export function SearchInterpretation({
  query,
  fallback,
}: {
  query: string;
  fallback: React.ReactNode;
}) {
  const [params, setParams] = useState<URLSearchParams | null>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    // Deferring until after mount also avoids the cancelled StrictMode probe.
    const timer = setTimeout(() => {
      post<Record<string, string | number>>('/api/v1/ai/search', { text: query }, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted)
            setParams(
              Object.keys(result).length
                ? new URLSearchParams(Object.entries(result).map(([k, v]) => [k, String(v)]))
                : null,
            );
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setUnavailable(true);
            setParams(null);
          }
        });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  if (params === undefined) return <p role="status">{t('Ищем на портале…')}</p>;
  if (!params)
    return (
      <>
        {unavailable && (
          <p role="status" className="mb-3 text-sm text-zinc-300">
            {t('AI-поиск временно недоступен. Ищем по ключевым словам.')}
          </p>
        )}
        {fallback}
      </>
    );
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
        <Button variant="secondary" onClick={() => setParams(null)}>
          {t('Искать по тексту')}
        </Button>
      </div>
    );
  return <Navigate replace to={'/listings?' + params} />;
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
  const types = useApiGet('/api/v1/motorcycle-types');
  const cover = draft.media[0]?.status === 'ready' ? draft.media[0] : undefined;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<DraftAnswer>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [reviewVersion, setReviewVersion] = useState<number>();
  async function generate() {
    setBusy(true);
    setError('');
    setSuggestions(undefined);
    try {
      const result = await post<DraftAnswer>(
        '/api/v1/listing-drafts/' + encodeURIComponent(draft.id) + '/ai-suggestions',
        { text, version: draft.version, photoId: cover?.id },
      );
      const keys = Object.keys(result).filter(
        (k) => result[k as keyof DraftAnswer] !== draft.fields[k as keyof DraftAnswer],
      );
      if (!keys.length) throw Error();
      setReviewVersion(draft.version);
      setSelected(keys);
      setSuggestions(Object.fromEntries(keys.map((k) => [k, result[k as keyof DraftAnswer]])));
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
        {suggestions && reviewVersion === draft.version && (
          <>
            <div className="space-y-2">
              {Object.entries(suggestions).map(([k, v]) => {
                const old = draft.fields[k as keyof DraftAnswer];
                // Price and currency are a single change.
                const group =
                  k === 'price' || k === 'currency'
                    ? Object.keys(suggestions).filter(
                        (key) => key === 'price' || key === 'currency',
                      )
                    : [k];
                return (
                  <label key={k} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(k)}
                      onChange={(e) =>
                        setSelected((prev) =>
                          e.target.checked
                            ? [...new Set([...prev, ...group])]
                            : prev.filter((key) => !group.includes(key)),
                        )
                      }
                    />
                    <span>
                      {t(fieldLabels[k] ?? k)} · {old != null && <del>{String(old)} </del>}
                      {k === 'category'
                        ? (types.data?.items.find((c) => c.id === v)?.label ?? String(v))
                        : String(v)}
                    </span>
                  </label>
                );
              })}
            </div>
            <Button
              type="button"
              disabled={!selected.length}
              onClick={() =>
                onApply(
                  Object.fromEntries(
                    Object.entries(suggestions).filter(([k]) => selected.includes(k)),
                  ),
                )
              }
            >
              {t('Применить выбранное')}
            </Button>
          </>
        )}
      </fieldset>
    </section>
  );
}

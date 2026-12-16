import { useId, useState } from 'react';
import { t } from '@/lib/language';
import type { ListingQuery } from '@/hooks/useListings';

type RangeProps = { query: ListingQuery } & (
  { kind: 'year' } | { kind: 'price'; currency: string; perItem?: boolean }
);

export function CatalogRange(props: RangeProps) {
  const year = props.kind === 'year';
  const names = year ? (['minYear', 'maxYear'] as const) : (['minPrice', 'maxPrice'] as const);
  const title =
    props.kind === 'year'
      ? t('Год выпуска')
      : (props.perItem ? t('Цена за 1 шт.') : t('Цена')) + ', ' + props.currency;
  const min = year ? 1800 : 0;
  const max = year ? 9999 : 9999999999.99;
  const errorId = useId();
  const [values, setValues] = useState(() => names.map((name) => String(props.query[name] ?? '')));
  const [touched, setTouched] = useState([false, false]);
  const [invalidNumber, setInvalidNumber] = useState([false, false]);
  const [from, to] = values.map(Number);
  const errors = values.map((value, i) => {
    if (invalidNumber[i] || (value && (Number(value) < min || Number(value) > max))) {
      return year
        ? t('Введите год от 1800 до 9999.')
        : t('Введите сумму от 0 до 9 999 999 999,99 с точностью до сотых.');
    }
    if (i === 1 && values[0] && value && to < from)
      return year
        ? t('Конечный год должен быть не раньше начального.')
        : t('Максимальная цена должна быть не ниже минимальной');
    return '';
  });
  function updateNumberValidity(index: number, input: HTMLInputElement) {
    const invalid = input.validity.badInput || input.validity.stepMismatch;
    setInvalidNumber((previous) => previous.map((value, i) => (i === index ? invalid : value)));
  }
  const firstError = errors.findIndex((error, i) => error && touched[i]);

  return (
    <fieldset className="min-w-0 sm:col-span-2">
      <legend className="mb-1.5 text-sm font-medium text-zinc-300">{title}</legend>
      <div className="bg-secondary/50 grid grid-cols-2 rounded-lg border border-white/15">
        {names.map((name, i) => {
          const label = i === 0 ? t('От') : 'До';
          return (
            <label
              key={name}
              className={
                'focus-within:ring-accent relative flex min-h-11 min-w-0 cursor-text items-center gap-2 px-3 focus-within:z-10 focus-within:ring-2 focus-within:ring-inset ' +
                (i === 0 ? 'rounded-l-lg' : 'rounded-r-lg border-l border-white/15')
              }
            >
              <span className="text-sm text-zinc-400">{label}</span>
              <input
                type="number"
                inputMode={year ? 'numeric' : 'decimal'}
                name={name}
                min={i === 1 && values[0] && !errors[0] ? from : min}
                max={max}
                step={year ? 1 : 0.01}
                value={values[i]}
                aria-label={title + ' — ' + label}
                aria-invalid={Boolean(touched[i] && errors[i])}
                aria-describedby={firstError === i ? errorId : undefined}
                className="w-full min-w-0 flex-1 [appearance:textfield] appearance-none bg-transparent text-base text-white tabular-nums outline-none [&::-webkit-inner-spin-button]:appearance-none"
                onChange={(event) => {
                  const input = event.currentTarget;
                  setValues(values.map((old, j) => (i === j ? input.value : old)));
                  updateNumberValidity(i, input);
                }}
                onBlur={() => setTouched((old) => old.map((v, j) => i === j || v))}
                onInvalid={(event) => {
                  event.preventDefault();
                  updateNumberValidity(i, event.currentTarget);
                  setTouched([true, true]);
                  if (
                    event.currentTarget.form?.querySelector('input:invalid, select:invalid') ===
                    event.currentTarget
                  )
                    event.currentTarget.focus();
                }}
              />
            </label>
          );
        })}
      </div>
      {firstError >= 0 && (
        <p id={errorId} aria-live="polite" className="mt-1.5 text-sm text-red-400">
          {errors[firstError]}
        </p>
      )}
    </fieldset>
  );
}

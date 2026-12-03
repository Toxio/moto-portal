import { t } from '@/lib/language';
import { useApiGet } from '@/hooks/useApiGet';
import { RequestError } from '@/components/ui/RequestError';
import { ListingBrandFilter } from './ListingBrandFilter';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import type { DraftFields } from './listingDraft';

import {
  seasonLabels,
  gearKinds,
  genderLabels,
  kindValues,
  kindFrom,
  sizesFor,
  sizeLabel,
} from './gearOptions';
const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label: t(label) }));

function GearBrand({
  brand,
  manufacturers,
}: {
  brand?: string | null;
  manufacturers: { value: string; name: string }[];
}) {
  const [selected, setSelected] = useState(brand ?? '');
  const choices = Array.from(
    new Set([...manufacturers.map((b) => b.value), ...(brand ? [brand] : [])]),
  ).sort((a, b) => a.localeCompare(b));
  return (
    <div className="grid gap-1.5 text-sm">
      <span>{t('Бренд производителя')}</span>
      <Select
        aria-label={t('Бренд производителя')}
        name={selected === '__other' ? undefined : 'brand'}
        value={selected}
        onChange={setSelected}
        options={[
          { value: '', label: t('Выберите бренд') },
          ...choices.map((value) => ({
            value,
            label: manufacturers.find((b) => b.value === value)?.name ?? value,
          })),
          { value: '__other', label: t('Другой бренд') },
        ]}
      />
      {selected === '__other' && (
        <Input
          aria-label={t('Название бренда')}
          name="brand"
          maxLength={120}
          placeholder={t('Введите название бренда')}
        />
      )}
    </div>
  );
}

export function GearFields({
  fields,
  filter = false,
  requireKind = false,
}: {
  filter?: boolean;
  requireKind?: boolean;
  fields: Pick<
    DraftFields,
    | 'brand'
    | 'gearKind'
    | 'gearSubtype'
    | 'gearGender'
    | 'gearSeason'
    | 'gearMaterial'
    | 'gearSizes'
  >;
}) {
  const [kind, setKind] = useState(fields.gearKind ?? undefined);
  const config = kind && gearKinds[kind];
  const initial = kind === (fields.gearKind ?? undefined) ? fields : {};
  const dictionaries = useApiGet('/api/v1/gear-dictionaries');
  const materialChoices = (dictionaries.data?.materials ?? [])
    .filter((m) => !kind || m.kinds.includes(kind) || m.id === initial.gearMaterial)
    .map((m) => ({ value: m.id, label: m.name }));
  if (initial.gearMaterial && !materialChoices.some((o) => o.value === initial.gearMaterial))
    materialChoices.push({ value: initial.gearMaterial, label: initial.gearMaterial });
  const manufacturers = (dictionaries.data?.brands ?? [])
    .filter((b) => kind && b.kinds.includes(kind))
    .map((b) => ({ ...b, value: b.value ?? b.name }));
  const legacy =
    !filter && !kind && (fields.gearMaterial || fields.gearSizes?.length || fields.gearSeason);
  return (
    <>
      <label className="grid gap-1.5 text-sm">
        {t('Вид экипировки')}
        {requireKind ? ' *' : ''}
        <Select
          aria-label={t('Вид экипировки')}
          name="gearKind"
          required={requireKind}
          value={kind ?? ''}
          onChange={(value) => setKind(kindFrom(value))}
          options={[
            { value: '', label: filter ? t('Все виды') : t('Выберите вид') },
            ...kindValues.map((value) => ({ value, label: t(gearKinds[value].label) })),
          ]}
        />
      </label>
      {(kind || initial.brand) &&
        (filter ? (
          <ListingBrandFilter
            key={'brand-' + kind}
            manufacturers={manufacturers.map((b) => ({ value: b.value, label: b.name }))}
            type="gear"
            gearKind={kind}
            brand={initial.brand ?? undefined}
          />
        ) : (
          <GearBrand key={'brand-' + kind} manufacturers={manufacturers} brand={initial.brand} />
        ))}
      {dictionaries.error && (
        <RequestError
          message={t('Не удалось загрузить справочники экипировки.')}
          retry={dictionaries.retry}
        />
      )}
      {!kind && !initial.brand && <input type="hidden" name="brand" value="" />}
      <label className="grid gap-1.5 text-sm">
        {t('Пол')}
        <Select
          aria-label={t('Пол')}
          name="gearGender"
          defaultValue={fields.gearGender ?? ''}
          options={[
            { value: '', label: filter ? t('Любой') : t('Не указан') },
            ...options(genderLabels),
          ]}
        />
      </label>
      <div key={'details-' + kind} className="contents">
        {config && Object.keys(config.subtypes).length > 0 && (
          <label className="grid gap-1.5 text-sm">
            {t(config.subtypeLabel)}
            <Select
              name="gearSubtype"
              aria-label={t(config.subtypeLabel)}
              defaultValue={initial.gearSubtype ?? ''}
              options={[
                { value: '', label: filter ? t('Любой') : t('Выберите вариант') },
                ...options(config.subtypes as Record<string, string>),
              ]}
            />
          </label>
        )}
        {(config || legacy || filter) && (
          <>
            {config?.season !== false && (
              <label className="grid gap-1.5 text-sm">
                Сезон
                <Select
                  name="gearSeason"
                  aria-label="Сезон"
                  defaultValue={initial.gearSeason ?? ''}
                  options={[
                    { value: '', label: filter ? t('Любой сезон') : t('Выберите сезон') },
                    ...options(seasonLabels),
                  ]}
                />
              </label>
            )}
            <label className="grid gap-1.5 text-sm">
              {kind === 'helmet' ? t('Материал оболочки') : t('Основной материал')}
              <Select
                name="gearMaterial"
                aria-label={t('Материал')}
                defaultValue={initial.gearMaterial ?? ''}
                options={[
                  { value: '', label: filter ? t('Любой материал') : t('Выберите материал') },
                  ...materialChoices,
                ]}
              />
            </label>
            <fieldset className="col-span-full">
              <legend className="mb-2 text-sm">
                {kind === 'boots' ? t('Размер обуви (EU)') : t('Размеры')}
              </legend>
              <div className="flex flex-wrap gap-2">
                {sizesFor(kind).map((size) => (
                  <label
                    key={size}
                    className="bg-secondary/50 has-checked:border-accent has-checked:bg-accent/10 flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-3 text-sm"
                  >
                    <input
                      className="accent-accent"
                      type="checkbox"
                      name="gearSizes"
                      value={size}
                      defaultChecked={initial.gearSizes?.includes(size)}
                    />
                    {sizeLabel(size)}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
      </div>
    </>
  );
}

export function GearSummary({ fields }: { fields: DraftFields }) {
  const dictionaries = useApiGet('/api/v1/gear-dictionaries');
  const values = [
    fields.gearKind && t(gearKinds[fields.gearKind].label),
    fields.gearSubtype &&
      fields.gearKind &&
      t(gearKinds[fields.gearKind].subtypes[fields.gearSubtype] ?? ''),
    fields.gearGender && t(genderLabels[fields.gearGender]),
    dictionaries.data?.brands.find((b) => b.value === fields.brand)?.name ?? fields.brand,
    fields.gearSeason && t(seasonLabels[fields.gearSeason]),
    fields.gearMaterial &&
      (dictionaries.data?.materials.find((m) => m.id === fields.gearMaterial)?.name ??
        fields.gearMaterial),
    fields.gearSizes?.length &&
      (fields.gearKind === 'boots' ? 'EU ' : '') + fields.gearSizes.map(sizeLabel).join(', '),
  ].filter(Boolean);
  return values.length ? <p className="text-muted my-2 text-sm">{values.join(' · ')}</p> : null;
}

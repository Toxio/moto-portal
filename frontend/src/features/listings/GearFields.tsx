import { ListingBrandFilter } from './ListingBrandFilter';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import type { DraftFields } from './listingDraft';

import {
  gearBrands,
  type GearKind,
  seasonLabels,
  materialLabels,
  gearKinds,
  genderLabels,
  kindValues,
  kindFrom,
  sizesFor,
  sizeLabel,
} from './gearOptions';
const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

function GearBrand({ brand, kind }: { brand?: string | null; kind?: GearKind }) {
  const [selected, setSelected] = useState(brand ?? '');
  const manufacturers = Object.keys(gearBrands).filter(
    (name) => kind && gearBrands[name].includes(kind),
  );
  const choices = Array.from(new Set([...manufacturers, ...(brand ? [brand] : [])])).sort((a, b) =>
    a.localeCompare(b),
  );
  return (
    <div className="grid gap-1.5 text-sm">
      <span>Бренд производителя</span>
      <Select
        aria-label="Бренд производителя"
        name={selected === '__other' ? undefined : 'brand'}
        value={selected}
        onChange={setSelected}
        options={[
          { value: '', label: 'Выберите бренд' },
          ...choices.map((value) => ({ value, label: value })),
          { value: '__other', label: 'Другой бренд' },
        ]}
      />
      {selected === '__other' && (
        <Input
          aria-label="Название бренда"
          name="brand"
          maxLength={120}
          placeholder="Введите название бренда"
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
  const materialChoices = options(materialLabels).filter((o) =>
    (
      config?.materials ??
      (filter
        ? Object.keys(materialLabels)
        : ['faux-leather', 'leather', 'textile', 'combined', 'textile-leather'])
    ).includes(o.value),
  );
  const legacy =
    !filter && !kind && (fields.gearMaterial || fields.gearSizes?.length || fields.gearSeason);
  return (
    <>
      <label className="grid gap-1.5 text-sm">
        Вид экипировки{requireKind ? ' *' : ''}
        <Select
          aria-label="Вид экипировки"
          name="gearKind"
          required={requireKind}
          value={kind ?? ''}
          onChange={(value) => setKind(kindFrom(value))}
          options={[
            { value: '', label: filter ? 'Все виды' : 'Выберите вид' },
            ...kindValues.map((value) => ({ value, label: gearKinds[value].label })),
          ]}
        />
      </label>
      {(kind || initial.brand) &&
        (filter ? (
          <ListingBrandFilter
            key={kind}
            type="gear"
            gearKind={kind}
            brand={initial.brand ?? undefined}
          />
        ) : (
          <GearBrand key={kind} kind={kind} brand={initial.brand} />
        ))}
      {!kind && !initial.brand && <input type="hidden" name="brand" value="" />}
      <label className="grid gap-1.5 text-sm">
        Пол
        <Select
          aria-label="Пол"
          name="gearGender"
          defaultValue={fields.gearGender ?? ''}
          options={[{ value: '', label: filter ? 'Любой' : 'Не указан' }, ...options(genderLabels)]}
        />
      </label>
      <div key={kind ?? ''} className="contents">
        {config && Object.keys(config.subtypes).length > 0 && (
          <label className="grid gap-1.5 text-sm">
            {config.subtypeLabel}
            <Select
              name="gearSubtype"
              aria-label={config.subtypeLabel}
              defaultValue={initial.gearSubtype ?? ''}
              options={[
                { value: '', label: filter ? 'Любой' : 'Выберите вариант' },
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
                    { value: '', label: filter ? 'Любой сезон' : 'Выберите сезон' },
                    ...options(seasonLabels),
                  ]}
                />
              </label>
            )}
            <label className="grid gap-1.5 text-sm">
              {kind === 'helmet' ? 'Материал оболочки' : 'Основной материал'}
              <Select
                name="gearMaterial"
                aria-label="Материал"
                defaultValue={initial.gearMaterial ?? ''}
                options={[
                  { value: '', label: filter ? 'Любой материал' : 'Выберите материал' },
                  ...materialChoices,
                ]}
              />
            </label>
            <fieldset className="col-span-full">
              <legend className="mb-2 text-sm">
                {kind === 'boots' ? 'Размер обуви (EU)' : 'Размеры'}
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
  const values = [
    fields.gearKind && gearKinds[fields.gearKind].label,
    fields.gearSubtype &&
      fields.gearKind &&
      gearKinds[fields.gearKind].subtypes[fields.gearSubtype],
    fields.gearGender && genderLabels[fields.gearGender],
    fields.brand,
    fields.gearSeason && seasonLabels[fields.gearSeason],
    fields.gearMaterial && materialLabels[fields.gearMaterial],
    fields.gearSizes?.length &&
      (fields.gearKind === 'boots' ? 'EU ' : '') + fields.gearSizes.map(sizeLabel).join(', '),
  ].filter(Boolean);
  return values.length ? <p className="text-muted my-2 text-sm">{values.join(' · ')}</p> : null;
}

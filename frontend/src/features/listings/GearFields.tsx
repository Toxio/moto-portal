import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import type { DraftFields } from './listingDraft';

import { seasonLabels, materialLabels, gearSizes } from './gearOptions';
const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

const manufacturers = [
  'AGV',
  'Alpinestars',
  'Dainese',
  'HJC',
  'REV’IT!',
  'Richa',
  'Shoei',
  'Sidi',
  'Spidi',
];
export function GearBrand({ brand }: { brand?: string | null }) {
  const [selected, setSelected] = useState(brand ?? '');
  const choices = Array.from(new Set([...manufacturers, ...(brand ? [brand] : [])]));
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
}: {
  filter?: boolean;
  fields: Pick<DraftFields, 'gearSeason' | 'gearMaterial' | 'gearSizes'>;
}) {
  return (
    <>
      <label className="grid gap-1.5 text-sm">
        Сезон
        <Select
          name="gearSeason"
          aria-label="Сезон"
          defaultValue={fields.gearSeason ?? ''}
          options={[
            { value: '', label: filter ? 'Любой сезон' : 'Выберите сезон' },
            ...options(seasonLabels),
          ]}
        />
      </label>
      <label className="grid gap-1.5 text-sm">
        Материал
        <Select
          name="gearMaterial"
          aria-label="Материал"
          defaultValue={fields.gearMaterial ?? ''}
          options={[
            { value: '', label: filter ? 'Любой материал' : 'Выберите материал' },
            ...options(materialLabels),
          ]}
        />
      </label>
      <fieldset className="col-span-full">
        <legend className="mb-2 text-sm">Размеры</legend>
        <div className="flex flex-wrap gap-2">
          {gearSizes.map((size) => (
            <label
              key={size}
              className="bg-secondary/50 has-checked:border-accent has-checked:bg-accent/10 flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-3 text-sm"
            >
              <input
                className="accent-accent"
                type="checkbox"
                name="gearSizes"
                value={size}
                defaultChecked={fields.gearSizes?.includes(size)}
              />
              {size}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

export function GearSummary({ fields }: { fields: DraftFields }) {
  const values = [
    fields.brand,
    fields.gearSeason && seasonLabels[fields.gearSeason],
    fields.gearMaterial && materialLabels[fields.gearMaterial],
    fields.gearSizes?.join(', '),
  ].filter(Boolean);
  return values.length ? <p className="text-muted my-2 text-sm">{values.join(' · ')}</p> : null;
}

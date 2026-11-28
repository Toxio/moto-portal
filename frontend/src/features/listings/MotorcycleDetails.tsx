import { groups, multiple } from './motorcycleFields';
import { useApiGet } from '@/hooks/useApiGet';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useAuth } from '@/features/auth/AuthContext';
import type { DraftFields } from './listingDraft';

export function BrandField({
  fields,
  required = false,
}: {
  fields: DraftFields;
  required?: boolean;
}) {
  const brands = useApiGet('/api/v1/motorcycle-brands');
  return (
    <>
      <label className="grid gap-1 text-sm">
        {required ? 'Марка *' : 'Марка'}
        <Select
          aria-label="Марка"
          name="brand"
          required={required}
          key={String(brands.loading)}
          defaultValue={fields.brand ?? ''}
          options={[
            { value: '', label: brands.loading ? 'Загрузка…' : 'Выберите марку' },
            ...Array.from(
              new Set([...(brands.data?.items ?? []), ...(fields.brand ? [fields.brand] : [])]),
            ).map((value) => ({ value, label: value })),
          ]}
        />
      </label>
      {brands.error && <RequestError message="Не удалось загрузить марки" retry={brands.retry} />}
    </>
  );
}
export function MotorcycleSelectors({ fields }: { fields: DraftFields }) {
  const types = useApiGet('/api/v1/motorcycle-types');
  return (
    <>
      <BrandField fields={fields} required />
      <label className="grid gap-1 text-sm">
        Тип мотоцикла
        <Select
          aria-label="Тип мотоцикла"
          name="category"
          key={String(types.loading)}
          defaultValue={fields.category ?? ''}
          options={[
            { value: '', label: 'Выберите тип' },
            ...(types.data?.items ?? []).map((t) => ({ value: t.id, label: t.label })),
          ]}
        />
      </label>
      {types.error && <RequestError message="Не удалось загрузить типы" retry={types.retry} />}
    </>
  );
}
export function MotorcycleDetails({
  fields,
  section,
}: {
  fields: DraftFields;
  section: 'specifics' | 'sale';
}) {
  const { user } = useAuth();
  const d = fields.motorcycle ?? {};
  return (
    <div className="space-y-5">
      {Object.entries(groups).map(([key, [label, ...options]]) => {
        if ((section === 'sale') !== ['deal', 'terms'].includes(key)) return null;
        const selected = d[key as keyof typeof d];
        return (
          <fieldset key={key}>
            <legend className="mb-2 font-semibold">{label}</legend>
            <input type="hidden" name={'group.' + key} value="1" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {options.map((option) => (
                <label
                  key={option}
                  className="bg-secondary/50 has-checked:border-accent flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm"
                >
                  <input
                    className="accent-red-600"
                    type={multiple.has(key) ? 'checkbox' : 'radio'}
                    name={'moto.' + key}
                    value={option}
                    defaultChecked={
                      Array.isArray(selected)
                        ? (selected as string[]).includes(option)
                        : option === (selected ?? (key === 'deal' ? 'Продажа' : ''))
                    }
                  />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      {section === 'specifics' && (
        <label className="grid gap-1">
          Объём двигателя, см³
          <Input type="number" name="moto.engine" min={1} max={20000} defaultValue={d.engine} />
        </label>
      )}
      {section === 'sale' && (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-semibold">Контакты для покупателей</legend>
          <label className="grid gap-1">
            Контактное лицо
            <Input name="moto.contact" maxLength={100} defaultValue={d.contact ?? user?.nickname} />
          </label>
          <label className="grid gap-1">
            Телефон
            <Input type="tel" name="moto.phone" maxLength={32} defaultValue={d.phone} />
          </label>
          <label className="grid gap-1">
            Публичный email
            <Input type="email" name="moto.email" maxLength={254} defaultValue={d.email} />
          </label>
        </fieldset>
      )}
    </div>
  );
}
export function MotorcycleSummary({ details }: { details: DraftFields['motorcycle'] }) {
  if (!details) return null;
  const labels: Record<string, string> = {
    ...Object.fromEntries(Object.entries(groups).map(([k, [v]]) => [k, v])),
    engine: 'Объём, см³',
    contact: 'Контактное лицо',
    phone: 'Телефон',
    email: 'Email',
    negotiable: 'Возможен торг',
  };
  return (
    <dl className="my-4 grid gap-2 text-sm">
      {Object.entries(details)
        .filter(([, v]) => Boolean(v))
        .map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted">{labels[k]}</dt>
            <dd>{Array.isArray(v) ? v.join(' · ') : v === true ? 'Да' : v}</dd>
          </div>
        ))}
    </dl>
  );
}

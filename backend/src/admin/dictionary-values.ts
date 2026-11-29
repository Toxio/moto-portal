import { flat, type ShowPropertyProps } from 'adminjs';

export default function DictionaryValues({ property, record }: ShowPropertyProps) {
  const values: (string | number)[] = flat.get(record.params, property.path) ?? [];
  const labels = values.map(
    (value) => property.availableValues?.find((option) => option.value === value)?.label ?? value,
  );
  return labels.length ? labels.join(', ') : '—';
}

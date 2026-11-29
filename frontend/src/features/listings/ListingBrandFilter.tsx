import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useListingFacets, type ListingQuery } from '@/hooks/useListings';

export function ListingBrandFilter({
  type,
  gearKind,
  brand,
  manufacturers = [],
}: Pick<ListingQuery, 'type' | 'gearKind' | 'brand'> & { manufacturers?: string[] }) {
  const facets = useListingFacets(type, gearKind);
  return (
    <>
      <label className="grid content-start gap-1.5 text-sm">
        {type === 'gear' ? 'Бренд производителя' : 'Марка'}
        <Select
          name="brand"
          aria-label={type === 'gear' ? 'Бренд производителя' : 'Марка'}
          defaultValue={brand ?? ''}
          options={[
            {
              value: '',
              label:
                facets.loading && !manufacturers.length
                  ? 'Загружаем…'
                  : type === 'gear'
                    ? 'Все бренды'
                    : 'Все марки',
            },
            ...Array.from(
              new Set([
                ...manufacturers,
                ...(facets.data?.brands ?? []),
                ...(brand ? [brand] : []),
              ]),
            )
              .sort((a, b) => a.localeCompare(b))
              .map((value) => ({ value, label: value })),
          ]}
        />
      </label>
      {facets.error && <RequestError message="Не удалось загрузить марки." retry={facets.retry} />}
    </>
  );
}

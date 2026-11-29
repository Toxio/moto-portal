import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useListingFacets, type ListingQuery } from '@/hooks/useListings';

export function ListingBrandFilter({
  type,
  gearKind,
  brand,
}: Pick<ListingQuery, 'type' | 'gearKind' | 'brand'>) {
  const facets = useListingFacets(type, gearKind);
  return (
    <>
      <Select
        name="brand"
        aria-label={type === 'gear' ? 'Бренд производителя' : 'Марка'}
        defaultValue={brand ?? ''}
        options={[
          {
            value: '',
            label: facets.loading
              ? 'Загружаем…'
              : type === 'gear'
                ? 'Все бренды производителей'
                : 'Все марки',
          },
          ...Array.from(new Set([...(facets.data?.brands ?? []), ...(brand ? [brand] : [])])).map(
            (value) => ({ value, label: value }),
          ),
        ]}
      />
      {facets.error && <RequestError message="Не удалось загрузить марки." retry={facets.retry} />}
    </>
  );
}

import { motorcycleSearchNames } from '../../../../backend/src/motorcycle-search-names';
import { t } from '@/lib/language';
import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useApiGet } from '@/hooks/useApiGet';
import { useListingFacets, type ListingQuery } from '@/hooks/useListings';

export function ListingBrandFilter({
  type,
  gearKind,
  brand,
  manufacturers = [],
}: Pick<ListingQuery, 'type' | 'gearKind' | 'brand'> & {
  manufacturers?: { value: string; label: string }[];
}) {
  const bikes = useApiGet('/api/v1/motorcycle-brands', '', undefined, type !== 'gear');
  const labels = type === 'gear' ? manufacturers : bikes.data?.options;
  const facets = useListingFacets(type, gearKind);
  return (
    <>
      <label className="grid content-start gap-1.5 text-sm">
        {type === 'gear' ? t('Бренд производителя') : 'Марка'}
        <Select
          name="brand"
          searchNames={motorcycleSearchNames}
          aria-label={type === 'gear' ? t('Бренд производителя') : 'Марка'}
          defaultValue={brand ?? ''}
          options={[
            {
              value: '',
              label:
                facets.loading && !manufacturers.length
                  ? t('Загружаем…')
                  : type === 'gear'
                    ? t('Все бренды')
                    : t('Все марки'),
            },
            ...Array.from(
              new Set([
                ...manufacturers.map((b) => b.value),
                ...(facets.data?.brands ?? []),
                ...(brand ? [brand] : []),
              ]),
            )
              .sort((a, b) => a.localeCompare(b))
              .map((value) => ({
                value,
                label: labels?.find((b) => b.value === value)?.label ?? value,
              })),
          ]}
        />
      </label>
      {facets.error && (
        <RequestError message={t('Не удалось загрузить марки.')} retry={facets.retry} />
      )}
    </>
  );
}

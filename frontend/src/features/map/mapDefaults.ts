import { t } from '@/lib/language';
import type { Account } from '@/features/auth/AuthContext';
import { REGIONS } from '@/lib/types';

export const getSharingRegions = () =>
  REGIONS.filter((region) => region !== 'Все регионы').map((value) => ({
    value,
    label: t(value),
  }));

export function profileMapRegion(user: Pick<Account, 'city' | 'mapRegion'> | null) {
  if (user?.mapRegion) return user.mapRegion;
  const city = user?.city.trim().toLowerCase().split(',')[0].trim();
  if (!city || ['киев', 'київ', 'kyiv', 'kiev'].includes(city)) return 'Киев и область';
  if (['львов', 'львів', 'lviv', 'lvov'].includes(city)) return 'Львов и область';
  if (['одесса', 'одеса', 'odesa', 'odessa'].includes(city)) return 'Одесса и область';
  return 'Другой регион';
}

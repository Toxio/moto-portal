import { useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage } from '@/lib/language';

export const useLanguage = () => useSyncExternalStore(subscribeLanguage, getLanguage);

import { createContext, useContext } from 'react';
export const savedPath = '/api/v1/me/listing-favorites';
export const compareLimit = 3;
export const SelectionContext = createContext<{
  compared: string[];
  toggleCompare: (id: string) => void;
  saved: Map<string, number>;
  ready: boolean;
  loadFailed: boolean;
  newDrops: number;
  setFavorite: (id: string, save: boolean) => Promise<void>;
  markRead: (id: string, version: number) => Promise<void>;
  refresh: () => void;
} | null>(null);
export function useSelection() {
  const value = useContext(SelectionContext);
  if (!value) throw new Error('SelectionProvider required');
  return value;
}

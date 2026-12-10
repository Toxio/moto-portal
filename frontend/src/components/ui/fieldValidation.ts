import { createContext, useContext, useId } from 'react';
import { t } from '@/lib/language';

export type FieldIssue = { message: string; detail?: string };

export const FieldValidation = createContext<{
  issues: Record<string, FieldIssue>;
  refresh: () => void;
} | null>(null);

export function useFieldValidation(name?: string) {
  const validation = useContext(FieldValidation);
  const id = useId();
  const issue = name && validation?.issues[name];
  return {
    id,
    message: issue ? [t(issue.message), issue.detail].filter(Boolean).join(' ') : undefined,
    attributes: issue
      ? { 'aria-invalid': true as const, 'aria-errormessage': id, 'aria-describedby': id }
      : {},
    refresh: validation?.refresh,
  };
}

import { useFieldValidation } from './fieldValidation';
import { t } from '@/lib/language';
import { useState } from 'react';
import ReactSelect, { createFilter } from 'react-select';

type Option = { value: string; label: string };

interface SelectProps {
  options: Option[];
  searchNames?: (value: string) => string[];
  'aria-label': string;
  name?: string;
  required?: boolean;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
}

export function Select({
  options,
  searchNames,
  defaultValue,
  value,
  onChange,
  required,
  ...props
}: SelectProps) {
  const feedback = useFieldValidation(props.name);
  const [localValue, setLocalValue] = useState(defaultValue ?? '');
  const placeholder = options.find((option) => option.value === '')?.label ?? t('Выберите вариант');
  const choices = required ? options.filter((option) => option.value !== '') : options;
  const selected = choices.find((option) => option.value === (value ?? localValue));

  return (
    <>
      <ReactSelect<Option, false>
        {...props}
        {...feedback.attributes}
        required={required}
        aria-required={required}
        unstyled
        options={choices}
        value={selected ?? null}
        onChange={(option) => {
          const next = option?.value ?? '';
          setLocalValue(next);
          onChange?.(next);
          feedback.refresh?.();
        }}
        placeholder={placeholder}
        isSearchable={Boolean(searchNames) || choices.length > 8}
        filterOption={
          searchNames
            ? createFilter({
                stringify: ({ label, value }) => [label, ...searchNames(value)].join(' '),
              })
            : undefined
        }
        noOptionsMessage={() => t('Ничего не найдено')}
        menuPlacement="auto"
        menuPortalTarget={document.body}
        styles={{ menuPortal: (base) => ({ ...base, zIndex: 80 }) }}
        components={{ IndicatorSeparator: null }}
        classNames={{
          container: () => 'min-w-0 text-sm',
          control: ({ isFocused }) =>
            'select-control min-h-11 rounded-lg border bg-secondary/50 px-3 py-2 text-white transition-colors ' +
            (isFocused
              ? 'border-accent ring-1 ring-accent/30'
              : 'border-white/10 hover:border-white/25'),
          placeholder: () => 'text-muted',
          dropdownIndicator: () => 'ml-2 text-zinc-400',
          menu: () =>
            'my-1 overflow-hidden rounded-lg border border-white/15 bg-zinc-900 text-sm text-white shadow-xl',
          menuList: () => 'p-1',
          option: ({ isSelected, isFocused }) =>
            'flex items-center justify-between gap-2 rounded-md px-3 py-2.5 ' +
            (isSelected
              ? "bg-accent/20 font-semibold after:float-right after:text-red-400 after:content-['✓']"
              : isFocused
                ? 'bg-white/10'
                : ''),
          noOptionsMessage: () => 'px-3 py-3 text-zinc-400',
        }}
      />
      {feedback.message && (
        <span id={feedback.id} role="alert" className="block text-sm text-red-400">
          {feedback.message}
        </span>
      )}
    </>
  );
}

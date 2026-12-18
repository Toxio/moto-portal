import { useNavigate } from 'react-router-dom';
import { Input } from '@/components/ui/Input';
import { t } from '@/lib/language';

type PortalSearchProps = {
  className?: string;
  value?: string;
  onChange?: (value: string) => void;
  onSearch?: () => void;
};

export function PortalSearch({ className, value, onChange, onSearch }: PortalSearchProps) {
  const navigate = useNavigate();
  return (
    <form
      role="search"
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const query = String(new FormData(form).get('q') ?? '').trim();
        if (!query) return;
        navigate('/search?' + new URLSearchParams({ q: query }).toString());
        form.reset();
        onChange?.('');
        onSearch?.();
      }}
    >
      <div className="relative">
        <Input
          name="q"
          type="search"
          enterKeyHint="search"
          placeholder={t('Поиск...')}
          aria-label={t('Поиск по порталу')}
          maxLength={1000}
          className="pr-10 md:max-lg:pl-2"
          value={value}
          onChange={onChange && ((event) => onChange(event.target.value))}
        />
        <button
          type="submit"
          aria-label={t('Найти')}
          className="text-muted absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg hover:text-white"
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 5 5" />
          </svg>
        </button>
      </div>
    </form>
  );
}

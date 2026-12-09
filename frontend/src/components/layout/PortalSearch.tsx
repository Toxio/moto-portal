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
      <Input
        name="q"
        type="search"
        enterKeyHint="search"
        placeholder={t('Поиск...')}
        aria-label={t('Поиск по порталу')}
        maxLength={200}
        className="md:max-lg:px-2"
        value={value}
        onChange={onChange && ((event) => onChange(event.target.value))}
      />
    </form>
  );
}

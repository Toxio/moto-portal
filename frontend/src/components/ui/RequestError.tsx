import { t } from '@/lib/language';
import { Button } from './Button';

export function RequestError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="my-4 flex flex-wrap items-center gap-3">
      <span className="text-muted text-sm">{message}</span>
      <Button type="button" size="sm" variant="secondary" onClick={retry}>
        {t('Повторить')}
      </Button>
    </div>
  );
}

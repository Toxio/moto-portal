import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Button } from '@/components/ui/Button';
import { ApiError, getJson } from '@/lib/api';

export function ServiceStatusPage() {
  useLanguage();
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getJson('/api/v1/health/ready', controller.signal)
      .then(({ status }) => {
        setMessage(
          status === 'ready' ? t('Сервис доступен.') : t('Получен неожиданный ответ сервиса.'),
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.code === 'DATABASE_UNAVAILABLE') {
          setMessage(t('База данных временно недоступна.'));
        } else {
          setMessage(t('Не удалось связаться с сервисом.'));
        }
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-8">
      <Helmet>
        <title>{t('Состояние сервиса — La Moto')}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <h1 className="text-3xl font-bold">{t('Состояние сервиса')}</h1>
      <p role="status" className="text-muted my-4">
        {message ?? t('Проверяем соединение…')}
      </p>
      <Button
        variant="secondary"
        disabled={message === null}
        onClick={() => {
          setMessage(null);
          setAttempt((previous) => previous + 1);
        }}
      >
        {t('Проверить снова')}
      </Button>
    </section>
  );
}

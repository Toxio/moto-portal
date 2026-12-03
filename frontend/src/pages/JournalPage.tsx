import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Tabs } from '@/components/ui/Tabs';
import { JournalModelsTab } from '@/features/journal/JournalModelsTab';
import { JournalVideosTab } from '@/features/journal/JournalVideosTab';

export function JournalPage() {
  const JOURNAL_TABS = [
    { id: 'videos', label: t('Видео') },
    { id: 'models', label: t('Модели') },
  ] as const;

  useLanguage();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'models' ? 'models' : 'videos';

  return (
    <>
      <Helmet>
        <title>{t('Мото журнал — La Moto')}</title>
        <meta name="description" content={t('Модели и видео для байкеров — La Moto Journal')} />
      </Helmet>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold">Журнал</h1>
          <p className="text-muted mt-2">{t('Модели и видео для байкеров')}</p>
        </div>

        <Tabs
          tabs={[...JOURNAL_TABS]}
          active={tab}
          onChange={(id) => setParams(id === 'models' ? { tab: id } : {})}
        />

        <div className="mt-6">
          {tab === 'models' && <JournalModelsTab />}
          {tab === 'videos' && <JournalVideosTab />}
        </div>
      </div>
    </>
  );
}

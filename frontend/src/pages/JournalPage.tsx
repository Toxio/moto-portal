import { useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Tabs } from '@/components/ui/Tabs';
import { JournalModelsTab } from '@/features/journal/JournalModelsTab';
import { JournalVideosTab } from '@/features/journal/JournalVideosTab';

const JOURNAL_TABS = [
  { id: 'models', label: 'Модели' },
  { id: 'videos', label: 'Видео' },
] as const;

export function JournalPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'videos' ? 'videos' : 'models';

  return (
    <>
      <Helmet>
        <title>Мото журнал — La Moto</title>
        <meta name="description" content="Модели и видео для байкеров — La Moto Journal" />
      </Helmet>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold">Журнал</h1>
          <p className="text-muted mt-2">Модели и видео для байкеров</p>
        </div>

        <Tabs
          tabs={[...JOURNAL_TABS]}
          active={tab}
          onChange={(id) => setParams(id === 'videos' ? { tab: id } : {})}
        />

        <div className="mt-6">
          {tab === 'models' && <JournalModelsTab />}
          {tab === 'videos' && <JournalVideosTab />}
        </div>
      </div>
    </>
  );
}

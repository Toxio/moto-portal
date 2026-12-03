import { t } from '@/lib/language';
import { useApiGet } from '@/hooks/useApiGet';
import { RequestError } from '@/components/ui/RequestError';
import type { ResponseBody } from '@/lib/api';
type JournalVideo = ResponseBody<'/api/v1/journal/videos'>['items'][number];
function VideoCard({ video }: { video: JournalVideo }) {
  const watchUrl = `https://www.youtube.com/watch?v=${video.youtubeId}`;

  return (
    <article className="glass-panel overflow-hidden rounded-xl">
      <div className="aspect-video w-full bg-black">
        <iframe
          loading="lazy"
          src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}`}
          title={video.title}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
      <div className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold sm:text-xl">{video.title}</h2>
        <p className="text-muted mt-2 text-sm">{video.channel}</p>
        <p className="text-muted mt-3 text-sm leading-relaxed">{video.description}</p>
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent mt-4 inline-block text-sm font-medium hover:underline"
        >
          {t('Смотреть на YouTube →')}
        </a>
      </div>
    </article>
  );
}

export function JournalVideosTab() {
  const { data, loading, error, retry } = useApiGet('/api/v1/journal/videos');
  if (error) return <RequestError message={t('Не удалось загрузить видео.')} retry={retry} />;
  if (loading) return <p role="status">{t('Загружаем видео…')}</p>;
  if (!data?.items.length) return <p>{t('Видео пока нет.')}</p>;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {data.items.map((video) => (
        <VideoCard key={video.id} video={video} />
      ))}
    </div>
  );
}

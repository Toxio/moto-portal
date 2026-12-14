import { HomeBlock } from '@/features/home/HomeBlock';
import { t } from '@/lib/language';
import { Link } from 'react-router-dom';
import { RequestError } from '@/components/ui/RequestError';
import { Skeleton } from '@/components/ui/Skeleton';
import { useApiGet } from '@/hooks/useApiGet';
import { useJournal } from '@/hooks/useJournal';

const cardLimit = 4;

export function HomeJournalSection() {
  const videos = useApiGet('/api/v1/journal/videos');
  const models = useJournal();
  const videoItems = videos.data?.items ?? [];
  const modelItems = models.data?.items ?? [];
  // Lead with one video. Extra videos fill any slots left by the model guides.
  const featuredVideos = videoItems.slice(0, Math.max(1, cardLimit - modelItems.length));
  const cards = [
    ...featuredVideos.map((video) => ({
      url: 'https://www.youtube.com/watch?v=' + encodeURIComponent(video.youtubeId),
      image: 'https://i.ytimg.com/vi/' + encodeURIComponent(video.youtubeId) + '/hqdefault.jpg',
      title: video.title,
      detail: video.channel,
      video: true,
    })),
    ...modelItems.slice(0, cardLimit - featuredVideos.length).map((model) => ({
      url: '/journal/' + encodeURIComponent(model.id),
      image: model.imageUrl,
      title: model.brand + ' ' + model.model,
      detail: model.year + ' · ' + model.engineVolume + ' см³ · ' + model.power + t(' л.с.'),
      video: false,
    })),
  ];
  const loading = videos.loading || models.loading;
  if (!cards.length && !loading && !videos.error && !models.error) return null;

  return (
    <HomeBlock block="journal" aria-labelledby="home-journal-title" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="home-journal-title" className="text-2xl font-bold">
          Журнал
        </h2>
        <Link to="/journal" className="text-accent text-sm hover:underline">
          {t('Весь журнал →')}
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {!cards.length &&
          loading &&
          Array.from({ length: cardLimit }, (_, i) => (
            <Skeleton key={i} className="h-24 sm:h-52" />
          ))}
        {cards.map((card) => (
          <Link
            key={card.url}
            to={card.url}
            target={card.video ? '_blank' : undefined}
            rel={card.video ? 'noopener noreferrer' : undefined}
            className="group glass-panel focus-visible:outline-accent grid min-w-0 grid-cols-[36%_1fr] overflow-hidden rounded-xl transition-colors hover:border-white/30 sm:grid-cols-1 sm:content-start"
          >
            <div className="relative min-h-24 overflow-hidden bg-zinc-900 sm:aspect-video">
              <img
                src={card.image}
                alt=""
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover"
              />
              {card.video && (
                <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
                  <span className="grid size-9 place-items-center rounded-full bg-black/75 text-sm text-white sm:size-11">
                    ▶
                  </span>
                </span>
              )}
            </div>
            <div className="min-w-0 self-center px-3 py-3 sm:self-start sm:px-4">
              <p className="text-xs font-medium text-zinc-400">
                {card.video ? t('Видео · YouTube ↗') : t('Обзор модели')}
              </p>
              <h3 className="mt-1 line-clamp-2 text-lg leading-tight font-semibold">
                {card.title}
              </h3>
              <p className="mt-1 text-xs text-zinc-300">{card.detail}</p>
            </div>
          </Link>
        ))}
      </div>
      {videos.error && (
        <RequestError message={t('Не удалось загрузить видео журнала.')} retry={videos.retry} />
      )}
      {models.error && (
        <RequestError message={t('Не удалось загрузить обзоры моделей.')} retry={models.retry} />
      )}
    </HomeBlock>
  );
}

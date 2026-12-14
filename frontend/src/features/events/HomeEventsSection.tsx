import { HomeBlock } from '@/features/home/HomeBlock';
import { t } from '@/lib/language';
import { Link } from 'react-router-dom';
import { EventCard } from '@/features/events/EventCard';
import { useEvents } from '@/hooks/useEvents';
import { Skeleton } from '@/components/ui/Skeleton';

export function HomeEventsSection() {
  const { events: upcomingEvents, loading } = useEvents('upcoming', 3);
  if (!loading && !upcomingEvents.length) return null;
  return (
    <HomeBlock block="events" className="home-promo-section min-w-0">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-bold">{t('Мотособытия')}</h2>
        <Link to="/events" className="text-accent text-sm hover:underline">
          {t('Все события →')}
        </Link>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {loading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="aspect-[4/3]" />)
          : upcomingEvents.map((event) => <EventCard key={event.id} event={event} />)}
      </div>
    </HomeBlock>
  );
}

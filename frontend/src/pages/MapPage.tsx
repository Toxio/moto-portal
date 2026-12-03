import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { useSearchParams, Link, useLocation } from 'react-router-dom';
import { ContactRiderPage } from './ConversationPage';
import { Helmet } from 'react-helmet-async';
import { FocusedRiderMap } from '@/features/map/FocusedRiderMap';
import { conversationUrl } from '@/features/messaging/api';
import { BikersMap } from '@/features/map/BikersMap';

export function MapPage() {
  useLanguage();
  const [params] = useSearchParams();
  const location = useLocation();
  const riderId = params.get('rider');
  const chatId = location.state?.conversationId;
  const chatUrl = typeof chatId === 'string' ? conversationUrl(chatId) : undefined;
  const bikerId = params.get('contact');
  if (bikerId) return <ContactRiderPage bikerId={bikerId} />;
  return (
    <>
      <Helmet>
        <title>{t('Карта байкеров — La Moto')}</title>
      </Helmet>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <h1 className="mb-4 text-3xl font-bold">{t('Карта байкеров')}</h1>
        {riderId ? (
          <div className="space-y-4">
            <nav className="flex flex-wrap gap-4 text-sm">
              {chatUrl && (
                <Link className="text-accent hover:underline" to={chatUrl}>
                  {t('← В диалог')}
                </Link>
              )}
              <Link to="/map" className="text-zinc-300 hover:underline">
                {t('Все байкеры')}
              </Link>
            </nav>
            <FocusedRiderMap key={riderId} riderId={riderId} chatUrl={chatUrl} />
          </div>
        ) : (
          <BikersMap showControls />
        )}
      </div>
    </>
  );
}

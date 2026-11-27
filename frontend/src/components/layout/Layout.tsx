import { Outlet, useLocation } from 'react-router-dom';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { AuthModal } from '@/features/auth/AuthModal';
import { InstallPwaPrompt } from '@/features/pwa/InstallPwaPrompt';

const previews: Record<string, string> = {
  events: 'Демо афиши. Здесь показаны примеры событий.',
  forum: 'Демо форума. Темы и ответы сохраняются только в этом браузере.',
  map: 'Демо карты. Профили и расположение байкеров приведены для примера.',
  journal: 'Демо журнала. Избранные модели сохраняются в этом браузере.',
};

export function Layout() {
  const preview = previews[useLocation().pathname.split('/')[1]];
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">
        {preview && (
          <p className="bg-secondary px-4 py-2 text-center text-sm text-white/80">{preview}</p>
        )}
        <Outlet />
      </main>
      <Footer />
      <AuthModal />
      <InstallPwaPrompt />
    </div>
  );
}

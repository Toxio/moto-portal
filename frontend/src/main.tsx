import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';
import { registerSW } from 'virtual:pwa-register';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { AppRouter } from '@/app/router';
import '@/styles/globals.css';

import { locale, t } from '@/lib/language';
document.documentElement.lang = locale;
document
  .querySelector('meta[name=description]')
  ?.setAttribute('content', t('Мотобарахолка для байкеров Украины и Европы'));
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </HelmetProvider>
  </StrictMode>,
);

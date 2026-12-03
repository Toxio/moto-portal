import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';
import { registerSW } from 'virtual:pwa-register';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { AppRouter } from '@/app/router';
import '@/styles/globals.css';

import { locale, subscribeLanguage, t } from '@/lib/language';
const description = document.querySelector('meta[name=description]');
function updateDocumentLanguage() {
  document.documentElement.lang = locale;
  description?.setAttribute('content', t('Мотобарахолка для байкеров Украины и Европы'));
}
updateDocumentLanguage();
subscribeLanguage(updateDocumentLanguage);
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

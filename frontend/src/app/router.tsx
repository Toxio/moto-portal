import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { Layout } from '@/components/layout/Layout';
import { Skeleton } from '@/components/ui/Skeleton';
import { DISABLED_NAV_ITEMS } from '@/lib/types';
import { GAME_PATH } from '@/game/constants';
import { HomePage } from '@/pages/HomePage';
import { ListingsPage } from '@/pages/ListingsPage';
import { ListingDetailPage } from '@/pages/ListingDetailPage';
import { MyListings } from '@/features/listings/MyListings';
import { ProfileMessages, ProfileSettings, ProfilePage } from '@/pages/ProfilePage';
import { ContactSellerPage, ConversationPage } from '@/pages/ConversationPage';
import { ServiceStatusPage } from '@/pages/ServiceStatusPage';
import { SearchPage } from '@/pages/SearchPage';

const ModelsPage = lazy(() =>
  import('@/pages/ModelsPage').then((m) => ({ default: m.ModelsPage })),
);
const GamePage = lazy(() => import('@/game/GamePage').then((m) => ({ default: m.GamePage })));

const ListingDraftPage = lazy(() => import('@/pages/ListingDraftPage'));
const SearchDialogPage = lazy(() => import('@/pages/SearchDialogPage'));

function PageLoader() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

const router = createBrowserRouter([
  {
    path: GAME_PATH,
    element: (
      <Suspense fallback={<div className="bg-primary min-h-svh" />}>
        <GamePage />
      </Suspense>
    ),
  },
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'listings', element: <ListingsPage /> },
      {
        path: 'listings/new',
        element: (
          <Suspense fallback={<PageLoader />}>
            <ListingDraftPage />
          </Suspense>
        ),
      },
      { path: 'listings/:id', element: <ListingDetailPage /> },
      { path: 'listings/:id/contact', element: <ContactSellerPage /> },
      {
        path: 'models',
        element: (
          <Suspense fallback={<PageLoader />}>
            <ModelsPage />
          </Suspense>
        ),
      },
      ...[...DISABLED_NAV_ITEMS.map(({ to }) => to), '/encyclopedia'].map((path) => ({
        path: path + '/*',
        element: <Navigate to="/" replace />,
      })),
      {
        path: 'profile',
        element: <ProfilePage />,
        children: [
          { index: true, element: <Navigate to="listings" replace /> },
          { path: 'listings', element: <MyListings /> },
          { path: 'settings', element: <ProfileSettings /> },
          { path: 'messages', element: <ProfileMessages /> },
          { path: 'messages/:id', element: <ConversationPage /> },
        ],
      },
      { path: 'status', element: <ServiceStatusPage /> },
      { path: 'search', element: <SearchPage /> },
      {
        path: 'search/dialog',
        element: (
          <Suspense fallback={<PageLoader />}>
            <SearchDialogPage />
          </Suspense>
        ),
      },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}

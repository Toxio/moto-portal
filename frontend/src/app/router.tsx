import { lazy, Suspense } from 'react';
import { useParams, createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { Layout } from '@/components/layout/Layout';
import { Skeleton } from '@/components/ui/Skeleton';
import { GAME_PATH } from '@/game/constants';
import { HomePage } from '@/pages/HomePage';
import { ListingsPage } from '@/pages/ListingsPage';
import { ListingDetailPage } from '@/pages/ListingDetailPage';
import { MyListings } from '@/features/listings/MyListings';
import { ProfileMessages, ProfileSettings, ProfilePage } from '@/pages/ProfilePage';
import { ContactSellerPage, ConversationPage } from '@/pages/ConversationPage';
import { ServiceStatusPage } from '@/pages/ServiceStatusPage';
import { SearchPage } from '@/pages/SearchPage';

const ForumPage = lazy(() => import('@/pages/ForumPage'));
const CompareListingsPage = lazy(() =>
  import('@/pages/CompareListingsPage').then((m) => ({ default: m.CompareListingsPage })),
);
const FavoriteListingsPage = lazy(() =>
  import('@/pages/FavoriteListingsPage').then((m) => ({ default: m.FavoriteListingsPage })),
);
const MapPage = lazy(() => import('@/pages/MapPage').then((m) => ({ default: m.MapPage })));
const EventsPage = lazy(() =>
  import('@/pages/EventsPage').then((m) => ({ default: m.EventsPage })),
);
const EventDetailPage = lazy(() =>
  import('@/pages/EventsPage').then((m) => ({ default: m.EventDetailPage })),
);
const JournalPage = lazy(() =>
  import('@/pages/JournalPage').then((m) => ({ default: m.JournalPage })),
);
const JournalModelDetailPage = lazy(() =>
  import('@/pages/JournalModelDetailPage').then((m) => ({ default: m.JournalModelDetailPage })),
);
function EncyclopediaRedirect() {
  const { id } = useParams();
  return (
    <Navigate replace to={id ? '/journal/' + encodeURIComponent(id) : '/journal?tab=models'} />
  );
}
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
      {
        path: 'map',
        element: (
          <Suspense fallback={<PageLoader />}>
            <MapPage />
          </Suspense>
        ),
      },
      { path: 'listings', element: <ListingsPage /> },
      {
        path: 'listings/new',
        element: (
          <Suspense fallback={<PageLoader />}>
            <ListingDraftPage />
          </Suspense>
        ),
      },
      {
        path: 'listings/compare',
        element: (
          <Suspense fallback={<PageLoader />}>
            <CompareListingsPage />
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
      {
        path: 'events',
        element: (
          <Suspense fallback={<PageLoader />}>
            <EventsPage />
          </Suspense>
        ),
      },
      {
        path: 'events/:id',
        element: (
          <Suspense fallback={<PageLoader />}>
            <EventDetailPage />
          </Suspense>
        ),
      },
      {
        path: 'journal',
        element: (
          <Suspense fallback={<PageLoader />}>
            <JournalPage />
          </Suspense>
        ),
      },
      {
        path: 'journal/:id',
        element: (
          <Suspense fallback={<PageLoader />}>
            <JournalModelDetailPage />
          </Suspense>
        ),
      },
      { path: 'encyclopedia/:id?', element: <EncyclopediaRedirect /> },
      {
        path: 'forum/:categoryId?/:threadId?',
        element: (
          <Suspense fallback={<PageLoader />}>
            <ForumPage />
          </Suspense>
        ),
      },
      {
        path: 'profile',
        element: <ProfilePage />,
        children: [
          { index: true, element: <Navigate to="listings" replace /> },
          { path: 'listings', element: <MyListings /> },
          {
            path: 'favorites',
            element: (
              <Suspense fallback={<PageLoader />}>
                <FavoriteListingsPage />
              </Suspense>
            ),
          },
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

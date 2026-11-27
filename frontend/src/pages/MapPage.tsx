import { Helmet } from 'react-helmet-async';
import { BikersMap } from '@/features/map/BikersMap';

export function MapPage() {
  return (
    <>
      <Helmet>
        <title>Карта байкеров — La Moto</title>
      </Helmet>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <h1 className="mb-4 text-3xl font-bold">Карта байкеров</h1>
        <BikersMap showControls />
      </div>
    </>
  );
}

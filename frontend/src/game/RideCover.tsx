import poster from './assets/kyiv-ride-poster.webp';
import './ride-cover.css';

export function RideCover({ loading = 'eager' }: { loading?: 'eager' | 'lazy' }) {
  return <img className="ride-cover" src={poster} alt="" loading={loading} draggable={false} />;
}

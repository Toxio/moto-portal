import { bikeIconImage } from './bikeIcons';

export function ProfileAvatar({ icon, photo }: { icon: string; photo?: string | null }) {
  const src = photo || bikeIconImage(icon);
  return src ? (
    <img
      src={src}
      alt=""
      className={photo ? 'size-full rounded-full object-cover' : 'size-full object-contain p-0.5'}
    />
  ) : (
    <>{icon}</>
  );
}

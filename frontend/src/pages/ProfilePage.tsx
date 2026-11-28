import { useEffect, useState, type FormEvent } from 'react';
import { Helmet } from 'react-helmet-async';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useLocation } from 'react-router-dom';
import { AccountRequired } from '@/features/auth/AccountRequired';
import { useAuth, type Account } from '@/features/auth/AuthContext';
import { MyListings } from '@/features/listings/MyListings';
import { Inbox } from '@/features/messaging/Inbox';

const bikeIcons = [
  ['🏍️', 'Мотоцикл'],
  ['🏁', 'Финишный флаг'],
  ['🌍', 'Глобус'],
  ['⚙️', 'Шестерня'],
  ['🏔️', 'Горы'],
  ['🕰️', 'Часы'],
] as const;

function ProfileForm({ user }: { user: Account }) {
  const { updateProfile } = useAuth();
  const [city, setCity] = useState(user.city);
  const [bikeIcon, setBikeIcon] = useState(user.bikeIcon);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      await updateProfile({ city: city.trim(), bikeIcon });
      setCity(city.trim());
      setFeedback('Профиль сохранён.');
    } catch {
      setFeedback('Не удалось сохранить профиль. Повторите попытку.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="glass-panel rounded-xl p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{user.nickname}</h2>
          {user.email && <p className="text-muted text-sm">{user.email}</p>}
          <p className="text-muted text-sm">
            ID профиля <code className="select-all">{user.id}</code>
          </p>
        </div>
      </div>
      <form onSubmit={save} className="space-y-4">
        <fieldset disabled={busy} className="space-y-4">
          <label className="grid gap-1 text-sm">
            Город
            <Input
              maxLength={120}
              value={city}
              autoComplete="address-level2"
              onChange={(e) => {
                setCity(e.target.value);
                setFeedback('');
              }}
            />
          </label>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm">Иконка мото</legend>
            {bikeIcons.map(([icon, name]) => (
              <label key={icon} title={name} className="cursor-pointer">
                <input
                  type="radio"
                  name="bikeIcon"
                  className="peer sr-only"
                  checked={bikeIcon === icon}
                  aria-label={name}
                  onChange={() => {
                    setBikeIcon(icon);
                    setFeedback('');
                  }}
                />
                <span
                  aria-hidden="true"
                  className="peer-checked:bg-accent/30 peer-checked:ring-accent inline-block rounded-lg bg-white/5 p-2 text-xl peer-checked:ring-2 peer-focus-visible:outline"
                >
                  {icon}
                </span>
              </label>
            ))}
          </fieldset>
          <Button type="submit" disabled={user.city === city.trim() && user.bikeIcon === bikeIcon}>
            Сохранить профиль
          </Button>
        </fieldset>
        {feedback && (
          <p role="status" className="text-sm">
            {feedback}
          </p>
        )}
      </form>
    </section>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (user && location.hash === '#listings')
      document.getElementById('listings')?.scrollIntoView();
    else if (!location.hash) window.scrollTo(0, 0);
  }, [location, user]);
  return (
    <>
      <Helmet>
        <title>Профиль — La Moto</title>
      </Helmet>
      <AccountRequired message="Войдите, чтобы открыть профиль и управлять своими объявлениями.">
        {user && (
          <div key={user.id} className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-3xl font-bold">Профиль</h1>
              {user.role === 'admin' && (
                <a href="/admin" className="text-accent text-sm font-medium hover:underline">
                  Открыть панель администратора
                </a>
              )}
            </div>
            <ProfileForm user={user} />
            <Inbox userId={user.id} />
            <div id="listings" className="scroll-mt-20">
              <MyListings />
            </div>
          </div>
        )}
      </AccountRequired>
    </>
  );
}

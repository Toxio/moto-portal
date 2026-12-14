import { enableBadgeOnMessageNavigation } from '@/lib/pwa';
import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { ProfileAvatar } from '@/features/auth/ProfileAvatar';
import { useEffect, useState, type FormEvent } from 'react';
import { Helmet } from 'react-helmet-async';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { getSharingRegions, profileMapRegion } from '@/features/map/mapDefaults';
import { MessengerChoices } from '@/features/listings/MessengerChoices';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Input } from '@/components/ui/Input';
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { AccountRequired } from '@/features/auth/AccountRequired';
import { useAuth, type Account } from '@/features/auth/AuthContext';
import { isCommunityRoom } from '@/features/messaging/communityRooms';
import { Inbox } from '@/features/messaging/Inbox';

import { adminBikeIcon } from '@/features/auth/bikeIcons';
import { BikeIconPicker } from '@/features/auth/BikeIconPicker';

import { AvatarSettings } from '@/features/auth/AvatarSettings';
import { CredentialSettings } from '@/features/auth/CredentialSettings';

function ProfileNickname({ nickname }: { nickname: string }) {
  const { updateProfile } = useAuth();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    const value = draft?.trim();
    if (!value || busy) return;
    setBusy(true);
    setError('');
    try {
      await updateProfile({ nickname: value });
      setDraft(null);
    } catch {
      setError(t('Не удалось сохранить профиль. Повторите попытку.'));
    } finally {
      setBusy(false);
    }
  }
  if (draft === null)
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <strong>{nickname}</strong>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            setError('');
            setDraft(nickname);
          }}
        >
          {t('Изменить ник')}
        </Button>
      </div>
    );
  return (
    <form className="my-3 max-w-md space-y-2" onSubmit={save}>
      <label className="grid gap-1 text-sm">
        {t('Ник')}
        <Input
          autoFocus
          autoComplete="nickname"
          maxLength={80}
          disabled={busy}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError('');
          }}
        />
      </label>
      {!draft.trim() && <p className="text-sm text-red-400">{t('Введите ник')}</p>}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !draft.trim() || draft.trim() === nickname}>
          {t('Сохранить')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => setDraft(null)}
        >
          {t('Отмена')}
        </Button>
      </div>
    </form>
  );
}

export function ProfileSettings() {
  useLanguage();
  const user = useOutletContext<Account>();
  const { updateProfile } = useAuth();
  const [contactName, setContactName] = useState(user.contactName ?? '');
  const [messengers, setMessengers] = useState({
    allowTelegram: !!user.allowTelegram,
    allowViber: !!user.allowViber,
  });
  const [phone, setPhone] = useState(user.phone ?? '');
  const [city, setCity] = useState(user.city);
  const [bikeIcon, setBikeIcon] = useState(user.bikeIcon);
  const [avatarSelected, setAvatarSelected] = useState(user.useAvatarOnMap);
  const useAvatarOnMap = !!user.avatarUrl && avatarSelected;
  const [allowMapMessages, setAllowMapMessages] = useState(user.allowMapMessages);
  const [mapRegion, setMapRegion] = useState(user.mapRegion ?? '');
  const [bikeType, setBikeType] = useState(user.bikeType ?? '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      await updateProfile({
        ...messengers,
        contactName: contactName.trim() || null,
        phone: phone.trim() || null,
        city: city.trim(),
        bikeIcon,
        useAvatarOnMap,
        allowMapMessages,
        mapRegion,
        bikeType: bikeType.trim(),
      });
      setBikeType(bikeType.trim());
      setContactName(contactName.trim());
      setCity(city.trim());
      setPhone(phone.trim().replace(/[ ()-]/g, ''));
      setFeedback(t('Профиль сохранён.'));
    } catch {
      setFeedback(t('Не удалось сохранить профиль. Повторите попытку.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="glass-panel rounded-xl p-5 sm:p-6">
        <div className="mb-5 wrap-anywhere">
          <h2 className="text-xl font-semibold">{t('Настройки профиля')}</h2>
          <ProfileNickname nickname={user.nickname} />
          {user.email && <p className="text-muted text-sm">{user.email}</p>}
          <p className="text-muted text-sm">
            {t('ID профиля ')}
            <code className="select-all">{user.id}</code>
          </p>
        </div>
        <AvatarSettings user={user} onRemove={() => setAvatarSelected(false)} />
        <form onSubmit={save} className="mt-4 space-y-4">
          <fieldset disabled={busy} className="space-y-4">
            <label className="grid gap-1 text-sm">
              {t('Город')}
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
            <label className="grid gap-1 text-sm">
              {t('Контактное лицо')}
              <Input
                maxLength={100}
                value={contactName}
                placeholder={user.nickname}
                autoComplete="name"
                onChange={(e) => {
                  setContactName(e.target.value);
                  setFeedback('');
                }}
              />
              <span className="text-muted text-xs">
                {t('Имя для новых объявлений. Если поле пустое, подставится ваш ник.')}
              </span>
            </label>
            <label className="grid gap-1 text-sm">
              {t('Телефон')}
              <PhoneInput
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setFeedback('');
                }}
              />
              <span className="text-muted text-xs">
                {t(
                  'Подставляется в новые объявления. Перед публикацией номер можно изменить или убрать.',
                )}
              </span>
            </label>
            <MessengerChoices
              value={messengers}
              onChange={(value) => {
                setMessengers(value);
                setFeedback('');
              }}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid content-start gap-1">
                <p className="text-sm">{t('Регион карты по умолчанию')}</p>
                <Select
                  aria-label={t('Регион карты по умолчанию')}
                  value={mapRegion}
                  options={[
                    {
                      value: '',
                      label:
                        t('По городу профиля · ') + t(profileMapRegion({ city, mapRegion: '' })),
                    },
                    ...getSharingRegions(),
                  ]}
                  onChange={(value) => {
                    setMapRegion(value);
                    setFeedback('');
                  }}
                />
              </div>
              <label className="grid content-start gap-1 text-sm">
                Модель мотоцикла
                <Input
                  value={bikeType}
                  maxLength={80}
                  placeholder={t('Например, Honda Africa Twin')}
                  onChange={(e) => {
                    setBikeType(e.target.value);
                    setFeedback('');
                  }}
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowMapMessages}
                onChange={(e) => {
                  setAllowMapMessages(e.target.checked);
                  setFeedback('');
                }}
              />
              {t('Разрешить новые личные чаты')}
            </label>
            <BikeIconPicker
              avatarUrl={user.avatarUrl}
              useAvatar={useAvatarOnMap}
              onAvatar={() => {
                setAvatarSelected(true);
                setFeedback('');
              }}
              onAdminIcon={
                user.role === 'admin'
                  ? () => {
                      setAvatarSelected(false);
                      setBikeIcon(adminBikeIcon);
                      setFeedback('');
                    }
                  : undefined
              }
              bikeIcon={bikeIcon}
              onChange={(icon) => {
                setAvatarSelected(false);
                setBikeIcon(icon);
                setFeedback('');
              }}
            />
            <Button
              type="submit"
              disabled={
                !!user.allowTelegram === messengers.allowTelegram &&
                !!user.allowViber === messengers.allowViber &&
                (user.contactName ?? '') === contactName.trim() &&
                (user.phone ?? '') === phone.trim() &&
                user.city === city.trim() &&
                user.allowMapMessages === allowMapMessages &&
                user.bikeIcon === bikeIcon &&
                user.useAvatarOnMap === useAvatarOnMap &&
                (user.mapRegion ?? '') === mapRegion &&
                (user.bikeType ?? '') === bikeType.trim()
              }
            >
              {t('Сохранить профиль')}
            </Button>
          </fieldset>
          {feedback && (
            <p role="status" className="text-sm">
              {feedback}
            </p>
          )}
        </form>
      </section>
      <CredentialSettings user={user} />
    </>
  );
}

export function ProfileMessages() {
  useLanguage();
  const user = useOutletContext<Account>();
  return <Inbox userId={user.id} />;
}

export function ProfilePage() {
  const sections = [
    {
      path: 'listings',
      label: t('Объявления'),
      title: t('Мои объявления'),
      icon: 'M4 5h16v14H4z M8 9h8 M8 13h5',
    },
    {
      path: 'messages',
      label: t('Сообщения'),
      title: t('Сообщения'),
      icon: 'M4 4h16v12H9l-5 4z M8 8h8 M8 12h5',
    },
    {
      path: 'favorites',
      label: t('Избранное'),
      title: t('Избранное'),
      icon: 'M12 20.5 3.9 13A5.2 5.2 0 0 1 12 6.4 5.2 5.2 0 0 1 20.1 13Z',
    },
    {
      path: 'settings',
      label: t('Настройки'),
      title: t('Настройки профиля'),
      icon: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 21v-2a8 8 0 0 1 16 0v2',
    },
  ] as const;

  useLanguage();
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const inConversation =
    (pathname.startsWith('/profile/messages/') && !!pathname.split('/')[3]) ||
    (pathname === '/profile/messages' && isCommunityRoom(new URLSearchParams(search).get('room')));
  const section = sections.find(({ path }) => pathname.split('/')[2] === path);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      <Helmet>
        <title>{section?.title ?? t('Личный кабинет')} — La Moto</title>
      </Helmet>
      <AccountRequired message={t('Войдите, чтобы открыть личный кабинет.')}>
        {user && (
          <div key={user.id} className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-10">
            <h1
              className={
                (inConversation ? 'sr-only md:not-sr-only ' : '') +
                'mb-5 text-3xl font-bold sm:mb-7'
              }
            >
              {t('Личный кабинет')}
            </h1>
            <div className="grid items-start gap-5 md:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
              <aside
                className={
                  (inConversation ? 'hidden md:block ' : '') +
                  'glass-panel overflow-hidden rounded-xl md:sticky md:top-20'
                }
              >
                <div className="flex items-center gap-3 border-b border-white/10 p-4">
                  <span
                    aria-hidden="true"
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-white/5 text-xl"
                  >
                    <ProfileAvatar icon={user.bikeIcon} photo={user.avatarUrl} />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold wrap-anywhere">{user.nickname}</p>
                    {user.city && <p className="text-muted text-sm wrap-anywhere">{user.city}</p>}
                  </div>
                </div>
                <nav
                  aria-label={t('Личный кабинет')}
                  className="grid grid-cols-2 gap-1 p-2 sm:grid-cols-4 md:grid-cols-1"
                >
                  {sections.map(({ path, label, icon }) => (
                    <NavLink
                      key={path}
                      to={'/profile/' + path}
                      onClick={path === 'messages' ? enableBadgeOnMessageNavigation : undefined}
                      className={({ isActive }) =>
                        'flex min-w-0 flex-col items-center gap-2 rounded-lg px-1 py-3 text-xs font-medium md:flex-row md:gap-3 md:px-3 md:text-sm ' +
                        (isActive
                          ? 'bg-accent/15 text-white'
                          : 'text-muted hover:bg-white/5 hover:text-white')
                      }
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="size-5 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      >
                        <path d={icon} />
                      </svg>
                      {label}
                    </NavLink>
                  ))}
                </nav>
                {user.role === 'admin' && (
                  <a
                    href="/admin"
                    className="text-muted block border-t border-white/10 px-4 py-3 text-sm hover:text-white"
                  >
                    {t('Панель администратора ↗')}
                  </a>
                )}
              </aside>
              <div className="min-w-0">
                <Outlet context={user} />
              </div>
            </div>
          </div>
        )}
      </AccountRequired>
    </>
  );
}

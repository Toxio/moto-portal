import { track } from '@/lib/analytics';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Button } from '@/components/ui/Button';
import { uploadBody } from '@/lib/photoUpload';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/features/auth/AuthContext';
import { usePolling } from '@/features/messaging/usePolling';
import { requestJson } from '@/lib/api';
import { locale, t } from '@/lib/language';
import { useForumDraft } from '@/features/forum/useForumDraft';
import { useLanguage } from '@/hooks/useLanguage';

const sections: Record<string, [string, string]> = {
  general: ['Общение', 'Знакомства, истории и вопросы на любые мототемы'],
  repair: ['Ремонт и обслуживание', 'Диагностика, расходники и инструменты'],
  tuning: ['Тюнинг', 'Подвеска, электроника и доработки'],
  gear: ['Экипировка', 'Шлемы, одежда и защита'],
  travel: ['Путешествия', 'Маршруты и советы в дороге'],
  clubs: ['Клубы и сообщества', 'Встречи, знакомства и совместные поездки'],
};
const base = '/api/v1/forum';
type Report = { reason: string; reportedRevision?: number };
type ArchivedReport = Report & { createdAt: string };
type DecisionContext = {
  entryId: number;
  excerpt: string;
  reason: string | null;
  reports: ArchivedReport[];
};
type Decision = {
  id: string;
  action: string;
  resource: string;
  recordId: string;
  createdAt: string;
  forumContext: DecisionContext | null;
};
type Entry = {
  id: number;
  parentId: number | null;
  category: string;
  title: string | null;
  body: string;
  author: { nickname: string; role?: string; forumMutedUntil?: string };
  createdAt: string;
  pinned: boolean;
  locked: boolean;
  hidden?: boolean;
  reports?: Report[];
  revision: number;
  editedAt?: string;
  editUntil?: number;
  moderationNote?: string;
  decision?: DecisionContext | null;
  likes?: { entryId: number }[];
  photo?: { width: number; height: number };
  _count: { replies: number; likes: number };
};
type Feed = { items: Entry[]; topic?: Entry; more: boolean };
const post = <T,>(path: string, body: unknown) =>
  requestJson<T>(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const panel = 'glass-panel rounded-xl p-4 sm:p-5';
const field = 'block w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-white';
const small =
  'rounded-md px-2 py-1 text-sm text-zinc-300 hover:bg-white/10 focus-visible:outline-accent';
const photoUrl = (id: number, size: 'thumb' | 'full', revision?: number) =>
  base + '/entries/' + id + '/photo/' + size + (revision ? '?v=' + revision : '');
const previewClass =
  'block h-auto w-auto max-h-80 max-w-full rounded-lg object-contain sm:max-h-96 sm:max-w-[min(100%,36rem)]';
const topicUrl = (category: string, id: number) => '/forum/' + category + '/' + id;
function date(value: string) {
  return new Date(value).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
function useRead<T>(url: string, once = false) {
  const loaded = useRef<string | null>(null);
  const [data, setData] = useState<T>();
  const read = useCallback(
    async (signal: AbortSignal) => {
      if (once && loaded.current === url) return;
      const value = await requestJson<T>(url, { signal });
      if (!signal.aborted) {
        loaded.current = url;
        setData(value);
      }
    },
    [url, once],
  );
  return { data, ...usePolling(read, 60000) };
}
function Load({ error, retry }: { error: unknown; retry: () => void }) {
  return error ? (
    <p role="alert">
      {t('Не удалось открыть страницу.')}{' '}
      <button className={small} onClick={retry}>
        {t('Повторить')}
      </button>
    </p>
  ) : (
    <Skeleton className="h-24 w-full" />
  );
}
function Categories() {
  const { data, error, refresh } = useRead<{ key: string; count: number }[]>(base + '/categories');
  if (error || !data) return <Load error={error} retry={refresh} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {data.map(({ key, count }) => (
        <Link to={'/forum/' + key} key={key} className={panel + ' group hover:border-accent/60'}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xl font-semibold">{t(sections[key][0])}</h2>
            <span aria-hidden="true" className="text-accent">
              →
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-300">{t(sections[key][1])}</p>
          <p className="mt-4 text-sm text-zinc-400">
            {t('Темы')} · {count}
          </p>
        </Link>
      ))}
    </div>
  );
}
function DiscardDialog({ stay, discard }: { stay: () => void; discard: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="discard-forum-draft"
      onCancel={(event) => {
        event.preventDefault();
        stay();
      }}
      className="fixed inset-0 m-auto w-[min(90vw,26rem)] rounded-xl border border-white/15 bg-zinc-900 p-5 text-white backdrop:bg-black/70"
    >
      <h2 id="discard-forum-draft" className="text-xl font-semibold">
        {t('Удалить черновик?')}
      </h2>
      <p className="my-4 text-zinc-300">{t('Вы потеряете текст и прикреплённое фото.')}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={stay}>{t('Продолжить писать')}</Button>
        <Button variant="secondary" onClick={discard}>
          {t('Удалить черновик')}
        </Button>
      </div>
    </dialog>
  );
}

function Editor({
  topic,
  editor,
  editing = false,
  busy,
  submit,
}: {
  topic: boolean;
  editor: ReturnType<typeof useForumDraft>;
  editing?: boolean;
  busy: boolean;
  submit: (title: string, body: string, photo?: string) => Promise<boolean>;
}) {
  const {
    draft: { title, body, photo },
    update,
    preparing,
    setPreparing,
  } = editor;
  const fileInput = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState('');
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function choose(file?: File) {
    setPhotoError('');
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setPhotoError(t('Выберите фото до 8 МБ.'));
      return;
    }
    setPreparing(true);
    try {
      const blob = await uploadBody(file, 3 * 1024 * 1024);
      const reader = new FileReader();
      const photo = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      if (active.current) update({ photo });
    } catch {
      setPhotoError(t('Не удалось открыть файл.'));
    } finally {
      setPreparing(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    await submit(title.trim(), body.trim(), photo);
  }
  return (
    <form onSubmit={save} className={panel + ' space-y-3'}>
      {topic && (
        <label className="block">
          {t('Название темы')}
          <input
            className={field}
            value={title}
            maxLength={150}
            disabled={busy}
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
      )}
      <label className="block">
        {t(topic ? 'Первое сообщение' : 'Ваш ответ')}
        <textarea
          className={field}
          rows={4}
          value={body}
          maxLength={8000}
          disabled={busy}
          onChange={(e) => update({ body: e.target.value })}
        />
      </label>
      <div className="grid justify-items-start gap-3 py-1">
        {photo && <img src={photo} alt={t('Прикреплённое фото')} className={previewClass} />}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInput}
            hidden
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
            disabled={preparing || busy}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              void choose(file);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 gap-2"
            disabled={preparing || busy}
            onClick={() => fileInput.current?.click()}
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="m3.5 17 4.5-4.5 3 3 5-6 5 6" />
            </svg>
            {t(preparing ? 'Подготовка фото…' : photo ? 'Заменить фото' : 'Прикрепить фото')}
          </Button>
          {photo ? (
            <Button
              variant="ghost"
              type="button"
              disabled={busy || preparing}
              onClick={() => update({ photo: undefined })}
            >
              {t('Убрать фото')}
            </Button>
          ) : (
            <span className="text-sm text-zinc-400">{t('До 8 МБ')}</span>
          )}
        </div>
      </div>
      {photoError && <p role="alert">{photoError}</p>}
      <Button
        disabled={
          busy ||
          preparing ||
          (editing && !editor.dirty) ||
          !body.trim() ||
          (topic && !title.trim())
        }
      >
        {t(editing ? 'Сохранить изменения' : topic ? 'Опубликовать тему' : 'Отправить ответ')}
      </Button>
    </form>
  );
}
function EditEntry({
  entry,
  returnTo,
  userId,
}: {
  entry: Entry;
  returnTo: string;
  userId: string;
}) {
  const [original] = useState(entry);
  const initial = {
    title: original.title ?? '',
    body: original.body,
    photo: original.photo ? photoUrl(original.id, 'full', original.revision) : undefined,
  };
  const editor = useForumDraft(
    JSON.stringify(['forum-edit', userId, original.id, original.revision]),
    initial,
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  async function save(title: string, body: string, photo?: string) {
    setBusy(true);
    setError('');
    try {
      await requestJson(base + '/entries/' + original.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision: original.revision,
          title: original.parentId === null ? title : undefined,
          body,
          photo: photo === initial.photo ? undefined : (photo ?? null),
        }),
      });
      editor.clear();
      nav(returnTo, { replace: true });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Попробуйте ещё раз.'));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">
        {t(original.parentId === null ? 'Редактировать тему' : 'Редактировать ответ')}
      </h1>
      <Editor
        topic={original.parentId === null}
        editing
        busy={busy}
        editor={editor}
        submit={save}
      />
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      <Link to={returnTo} replace className={small}>
        {t('Отмена')}
      </Link>
      {editor.blocker.state === 'blocked' && (
        <DiscardDialog
          stay={editor.blocker.reset}
          discard={() => {
            editor.clear();
            editor.blocker.proceed?.();
          }}
        />
      )}
    </section>
  );
}
function EditPage({
  category,
  id,
  entryId,
  page,
  userId,
}: {
  category: string;
  id: string;
  entryId: string;
  page: number;
  userId: string;
}) {
  const { data, error, refresh } = useRead<Feed>(base + '/topics/' + id + '?page=' + page, true);
  const returnTo = topicUrl(category, Number(id)) + (page > 1 ? '?page=' + page : '');
  if (!data) return <Load error={error} retry={refresh} />;
  const entry = [data.topic, ...data.items].find((e) => e && String(e.id) === entryId);
  if (data.topic?.category !== category || !entry?.editUntil)
    return (
      <p>
        {t('Редактирование недоступно.')}{' '}
        <Link className="underline" to={returnTo}>
          {t('К теме')}
        </Link>
      </p>
    );
  return <EditEntry entry={entry} returnTo={returnTo} userId={userId} />;
}
function ReportEvidence({ entryId, revision }: { entryId: number; revision?: number }) {
  const [open, setOpen] = useState(false);
  if (revision === undefined) return null;
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)} className="mt-1 text-sm text-zinc-300">
      <summary className="cursor-pointer">{t('Версия на момент жалобы')}</summary>
      {open && <ReportedContent url={base + '/entries/' + entryId + '/reported/' + revision} />}
    </details>
  );
}
function ReportedContent({ url }: { url: string }) {
  const { data, error, refresh } = useRead<{
    title: string | null;
    body: string;
    hasPhoto: boolean;
  }>(url + '/content');
  if (!data) return <Load error={error} retry={refresh} />;
  return (
    <div className="my-2 space-y-2 border-l border-white/15 pl-3">
      {data.title && <strong>{data.title}</strong>}
      <p className="break-words whitespace-pre-wrap">{data.body}</p>
      {data.hasPhoto && (
        <a href={url + '/photo'} target="_blank" rel="noopener noreferrer">
          <img src={url + '/photo'} alt={t('Прикреплённое фото')} className={previewClass} />
        </a>
      )}
    </div>
  );
}
const forumStatus = 'font-semibold text-red-400';
const decisionLabels: Record<string, string> = {
  pin: 'Тема закреплена',
  unpin: 'Тема откреплена',
  lock: 'Обсуждение закрыто',
  unlock: 'Обсуждение открыто',
  hide: 'Публикация скрыта',
  restore: 'Публикация восстановлена',
  dismiss: 'Жалоба отклонена',
  mute: 'Автору ограничили публикации',
  unmute: 'Автору разрешили публикации',
};
function ArchivedReports({ reports, entryId }: { reports?: ArchivedReport[]; entryId: number }) {
  if (!reports?.length) return null;
  return (
    <section className="mt-4 border-t border-white/10 pt-3">
      <h3 className="text-sm font-semibold text-zinc-300">{t('Жалобы, учтённые при решении')}</h3>
      <ul className="mt-2 space-y-2">
        {reports.map((r, i) => (
          <li
            key={i}
            className="border-l-2 border-amber-400/60 pl-3 break-words whitespace-pre-wrap"
          >
            {r.reason}
            <ReportEvidence entryId={entryId} revision={r.reportedRevision} />
          </li>
        ))}
      </ul>
    </section>
  );
}
function ModerationTabs({ view }: { view: string }) {
  return (
    <nav className="flex flex-wrap gap-x-4 gap-y-2">
      {Object.entries({
        reports: 'Жалобы',
        hidden: 'Скрытые публикации',
        history: 'История решений',
      }).map(([key, label]) => (
        <Link
          key={key}
          aria-current={view === key ? 'page' : undefined}
          className={view === key ? 'text-accent' : ''}
          to={key === 'reports' ? '/forum/moderation' : '?view=' + key}
        >
          {t(label)}
        </Link>
      ))}
    </nav>
  );
}
function ModerationHistory({ page }: { page: number }) {
  const { data, error, refresh } = useRead<{ items: Decision[]; more: boolean }>(
    base + '/moderation/history?page=' + page,
  );
  return (
    <div className="space-y-4">
      <ModerationTabs view="history" />
      {!data ? (
        <Load error={error} retry={refresh} />
      ) : (
        <>
          {data.items.map((d) => {
            const [action, ...oldNote] = d.action.split(' · ');
            const note = d.forumContext?.reason || oldNote.join(' · ');
            return (
              <article key={d.id} className={panel}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className={forumStatus}>{t(decisionLabels[action] ?? action)}</h2>
                  <time className="text-sm text-zinc-400" dateTime={d.createdAt}>
                    {new Date(d.createdAt).toLocaleString(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </time>
                </div>
                {d.forumContext ? (
                  <p className="mt-2 break-words text-zinc-300">{d.forumContext.excerpt}</p>
                ) : (
                  d.resource === 'ForumEntry' && (
                    <p className="text-sm text-zinc-400">#{d.recordId}</p>
                  )
                )}
                {note && (
                  <p className="mt-2 break-words">
                    {t('Причина решения')} · {note}
                  </p>
                )}
                {d.forumContext && (
                  <ArchivedReports
                    reports={d.forumContext.reports}
                    entryId={d.forumContext.entryId}
                  />
                )}
              </article>
            );
          })}
          {!data.items.length && <p className="text-zinc-400">{t('Список пуст')}</p>}
          {(page > 1 || data.more) && (
            <nav className="flex items-center gap-4">
              {page > 1 && <Link to={'?view=history&page=' + (page - 1)}>{t('Назад')}</Link>}
              {page}
              {data.more && <Link to={'?view=history&page=' + (page + 1)}>{t('Далее')}</Link>}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
function Discussion({
  category,
  id,
  queue,
  page,
  hidden,
}: {
  category: string;
  id?: string;
  queue: boolean;
  page: number;
  hidden: boolean;
}) {
  const { user, openAuthModal } = useAuth();
  const admin = user?.role === 'admin';
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const url = queue
    ? '/moderation?view=' + (hidden ? 'hidden' : 'reports') + '&page=' + page
    : (id ? '/topics/' + id : '/categories/' + category) + '?page=' + page;
  const { data, error, refresh } = useRead<Feed>(base + url);
  const viewedTopic = useRef<number | null>(null);
  const loadedTopic = data?.topic;
  useEffect(() => {
    if (
      id &&
      loadedTopic?.category === category &&
      String(loadedTopic.id) === id &&
      viewedTopic.current !== loadedTopic.id
    ) {
      viewedTopic.current = loadedTopic.id;
      track('forum_topic_viewed');
    }
  }, [id, category, loadedTopic]);
  const editor = useForumDraft(JSON.stringify(['forum-draft', user?.id, category, id]));
  const [cancelRequested, setCancelRequested] = useState(false);
  const [writing, setWriting] = useState(!id && !queue && !!user && editor.dirty),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const [prompt, setPrompt] = useState<{ id: number; action: string; revision: number } | null>(
      null,
    ),
    [reason, setReason] = useState('');
  function toPage(n: number) {
    const next = new URLSearchParams(params);
    next.set('page', String(n));
    setParams(next);
  }
  async function run(fn: () => Promise<void>, notice = '') {
    if (busy) return false;
    setBusy(true);
    setMessage('');
    try {
      await fn();
      refresh();
      setMessage(notice);
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t('Попробуйте ещё раз.'));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function action(entry: Entry, value: string, note = '') {
    return run(
      async () => {
        await post(
          '/entries/' + entry.id + (value === 'report' ? '/report' : '/moderate'),
          value === 'report'
            ? { reason: note, revision: prompt?.revision }
            : { action: value, ...(note && { reason: note }) },
        );
        setPrompt(null);
      },
      t(value === 'report' ? 'Жалоба отправлена' : 'Готово'),
    );
  }
  function tools(e: Entry) {
    const button = (label: string, value: string, ask = false) => (
      <button
        className={small}
        disabled={busy}
        onClick={() => {
          if (ask) {
            setPrompt({ id: e.id, action: value, revision: e.revision });
            setReason('');
          } else void action(e, value);
        }}
      >
        {t(label)}
      </button>
    );
    return (
      <>
        {admin ? (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-zinc-400">{t('Модерация')}</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {e.parentId === null && (
                <>
                  {button(e.pinned ? 'Открепить' : 'Закрепить', e.pinned ? 'unpin' : 'pin')}
                  {button(
                    e.locked ? 'Открыть обсуждение' : 'Закрыть обсуждение',
                    e.locked ? 'unlock' : 'lock',
                  )}
                </>
              )}
              {button(
                e.hidden ? 'Восстановить' : 'Скрыть публикацию',
                e.hidden ? 'restore' : 'hide',
                !e.hidden,
              )}
              {e.author.role &&
                e.author.role !== 'admin' &&
                (e.author.forumMutedUntil && Date.parse(e.author.forumMutedUntil) > Date.now()
                  ? button('Разрешить автору писать', 'unmute')
                  : button('Ограничить автора на 7 дней', 'mute', true))}
              {!!e.reports?.length && button('Отклонить жалобу', 'dismiss')}
            </div>
          </details>
        ) : (
          user && button('Пожаловаться', 'report', true)
        )}
        {prompt?.id === e.id && (
          <form
            className="mt-4 grid gap-4 border-t border-white/10 pt-4 sm:mt-5 sm:pt-5"
            onSubmit={(event) => {
              event.preventDefault();
              void action(e, prompt.action, reason.trim());
            }}
          >
            <label className="grid gap-2">
              <span className="text-sm font-semibold text-zinc-200">
                {t(prompt.action === 'report' ? 'Причина жалобы' : 'Причина')}
              </span>
              <textarea
                autoFocus
                className={
                  field +
                  ' focus-visible:border-accent focus-visible:outline-accent min-h-24 resize-y leading-6 focus-visible:outline-2 focus-visible:outline-offset-2'
                }
                rows={3}
                value={reason}
                maxLength={500}
                onChange={(ev) => setReason(ev.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <Button className="min-h-11" disabled={busy || !reason.trim()}>
                {t(prompt.action === 'report' ? 'Отправить жалобу' : 'Подтвердить')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                onClick={() => setPrompt(null)}
              >
                {t('Отмена')}
              </Button>
            </div>
          </form>
        )}
      </>
    );
  }
  if (!data) return <Load error={error} retry={refresh} />;
  if (id && data.topic?.category !== category) return <p>{t('Публикация недоступна.')}</p>;
  const topic = data.topic;
  function flags(e: Entry) {
    if (!e.pinned && !e.locked) return null;
    return (
      <span className={forumStatus + ' inline-flex flex-wrap gap-x-2 text-sm'}>
        {e.pinned && <span>{t('Закреплено')}</span>}
        {e.locked && <span>{t('Обсуждение закрыто')}</span>}
      </span>
    );
  }
  function article(e: Entry) {
    return (
      <article key={e.id} className={panel}>
        <header className="flex flex-wrap items-baseline gap-x-3">
          <strong>{e.author.nickname}</strong>
          <time className="text-sm text-zinc-400" dateTime={e.createdAt}>
            {date(e.createdAt)}
          </time>
          {e.editedAt && <span className={forumStatus + ' text-sm'}>{t('Отредактировано')}</span>}
          {flags(e)}
        </header>
        {queue && (
          <Link className="text-accent underline" to={topicUrl(e.category, e.parentId ?? e.id)}>
            {e.title ?? t('К теме')}
          </Link>
        )}
        <p className="my-3 break-words whitespace-pre-wrap">
          {e.body.split(/(https:\/\/[^\s<>]+)/g).map((part, i) =>
            part.startsWith('https://') ? (
              <a
                key={i}
                href={part}
                className="text-accent underline"
                target="_blank"
                rel="ugc noopener noreferrer"
              >
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </p>
        {e.photo && (
          <a
            href={photoUrl(e.id, 'full', e.revision)}
            className="mb-3 block w-fit max-w-full cursor-zoom-in"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              src={photoUrl(e.id, 'full', e.revision)}
              width={e.photo.width}
              height={e.photo.height}
              alt={t('Фото в обсуждении')}
              loading="lazy"
              className={previewClass}
            />
          </a>
        )}
        {!queue && (
          <button
            className={small}
            aria-pressed={!!e.likes?.length}
            disabled={busy}
            aria-label={t('Нравится')}
            onClick={() =>
              user
                ? void run(async () => {
                    await post('/entries/' + e.id + '/like', { liked: !e.likes?.length });
                  })
                : openAuthModal()
            }
          >
            {e.likes?.length ? '♥' : '♡'} {e._count.likes}
          </button>
        )}
        {queue &&
          e.reports?.map((r, i) => (
            <div className="text-sm text-amber-300" key={i}>
              {t('Жалоба')} · {r.reason}
              <ReportEvidence entryId={e.id} revision={r.reportedRevision} />
            </div>
          ))}
        {e.hidden && (
          <p>
            {t('Причина')} · {e.moderationNote}
          </p>
        )}
        {queue && <ArchivedReports reports={e.decision?.reports} entryId={e.id} />}
        {!queue && e.editUntil && e.editUntil > Date.now() ? (
          <Link className={small} to={'?page=' + page + '&edit=' + e.id}>
            {t('Редактировать')}
          </Link>
        ) : null}
        {tools(e)}
      </article>
    );
  }
  return (
    <div className="space-y-4">
      {(cancelRequested || editor.blocker.state === 'blocked') && (
        <DiscardDialog
          stay={() => {
            editor.blocker.reset?.();
            setCancelRequested(false);
          }}
          discard={() => {
            editor.clear();
            setCancelRequested(false);
            if (editor.blocker.state === 'blocked') editor.blocker.proceed();
            else setWriting(false);
          }}
        />
      )}
      {queue ? (
        <ModerationTabs view={hidden ? 'hidden' : 'reports'} />
      ) : topic ? (
        <>
          <h1 className="text-3xl font-bold break-words">{topic.title}</h1>
          {article(topic)}
        </>
      ) : (
        <Button
          disabled={busy || editor.preparing}
          onClick={() => {
            if (!user) openAuthModal();
            else if (writing && editor.dirty) setCancelRequested(true);
            else setWriting(!writing);
          }}
        >
          {t(writing ? 'Отмена' : 'Новая тема')}
        </Button>
      )}
      {writing && (
        <Editor
          editor={editor}
          topic
          busy={busy}
          submit={(title, body, photo) =>
            run(async () => {
              const result = await post<{ id: number }>('/topics', {
                category,
                title,
                body,
                photo,
              });
              editor.clear();
              track('forum_topic_created');
              nav(topicUrl(category, result.id));
            })
          }
        />
      )}
      {message && (
        <p role="status" className={forumStatus}>
          {message}
        </p>
      )}
      {data.items.map((e) =>
        queue || topic ? (
          article(e)
        ) : (
          <Link
            key={e.id}
            className={panel + ' hover:border-accent/60 flex items-center gap-3 sm:gap-4'}
            to={topicUrl(category, e.id)}
          >
            {e.photo && (
              <img
                src={photoUrl(e.id, 'thumb', e.revision)}
                alt=""
                loading="lazy"
                className="h-16 w-20 shrink-0 rounded-lg bg-zinc-900 object-contain sm:h-20 sm:w-28"
              />
            )}
            <div className="min-w-0">
              {flags(e)}
              <h2 className="text-xl font-semibold break-words">{e.title}</h2>
              <p className="mt-2 text-sm text-zinc-400">
                {e.author.nickname} · {date(e.createdAt)} · {t('Ответы')} {e._count.replies}
              </p>
            </div>
          </Link>
        ),
      )}
      {!data.items.length && (
        <p className="text-zinc-400">
          {t(queue ? 'Список пуст' : topic ? 'Ответов пока нет' : 'В этом разделе пока нет тем')}
        </p>
      )}
      {(page > 1 || data.more) && (
        <nav className="flex items-center gap-4">
          <Button variant="secondary" disabled={page === 1} onClick={() => toPage(page - 1)}>
            {t('Назад')}
          </Button>
          {page}
          <Button variant="secondary" disabled={!data.more} onClick={() => toPage(page + 1)}>
            {t('Далее')}
          </Button>
        </nav>
      )}
      {topic &&
        !topic.locked &&
        (user ? (
          <Editor
            editor={editor}
            topic={false}
            busy={busy}
            submit={(_, body, photo) =>
              run(async () => {
                const result = await post<{ page: number }>('/topics/' + topic.id + '/replies', {
                  body,
                  photo,
                });
                editor.clear();
                track('forum_reply_sent');
                if (page !== result.page) toPage(result.page);
              })
            }
          />
        ) : (
          <Button onClick={openAuthModal}>{t('Войти, чтобы ответить')}</Button>
        ))}
    </div>
  );
}
export default function ForumPage() {
  useLanguage();
  const { categoryId, threadId } = useParams();
  const [params] = useSearchParams();
  const { user, loading } = useAuth();
  const queue = categoryId === 'moderation';
  const name = categoryId && Object.hasOwn(sections, categoryId) ? sections[categoryId][0] : null;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  const hidden = params.get('view') === 'hidden';
  let body: ReactNode;
  if (!categoryId) body = <Categories />;
  else if (queue && loading) body = <Skeleton className="h-24" />;
  else if ((!name && !(queue && user?.role === 'admin')) || (threadId && !/^\d+$/.test(threadId)))
    body = <p>{t('Публикация недоступна.')}</p>;
  else if (threadId && params.has('edit'))
    body = loading ? (
      <Skeleton className="h-24" />
    ) : user ? (
      <EditPage
        key={[categoryId, threadId, params.get('edit'), user.id, page].join('-')}
        userId={user.id}
        category={categoryId}
        id={threadId}
        entryId={params.get('edit')!}
        page={page}
      />
    ) : (
      <p>{t('Редактирование недоступно.')}</p>
    );
  else if (queue && params.get('view') === 'history')
    body = <ModerationHistory key={page} page={page} />;
  else
    body = (
      <Discussion
        key={[categoryId, threadId, page, hidden, user?.id].join('-')}
        category={categoryId}
        id={threadId}
        queue={queue}
        page={page}
        hidden={hidden}
      />
    );
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8">
      <Helmet>
        <title>{t(name ?? 'Форум')} — La Moto</title>
      </Helmet>
      {categoryId && (
        <nav className="flex gap-3 text-sm text-zinc-300">
          <Link to="/forum">← {t('Форум')}</Link>
          {threadId && name && <Link to={'/forum/' + categoryId}>{t(name)}</Link>}
        </nav>
      )}
      {!threadId && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">{t(queue ? 'Модерация' : (name ?? 'Форум'))}</h1>
          {!queue && user?.role === 'admin' && (
            <Link to="/forum/moderation" className={small}>
              {t('Модерация форума')} →
            </Link>
          )}
        </div>
      )}
      {body}
    </div>
  );
}

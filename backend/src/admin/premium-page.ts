import { createElement as h, useEffect, useState } from 'react';
import { Box, Button, H2 } from '@adminjs/design-system';

const queue = '/admin/premium-queue';
const tabs = {
  pending: 'На рассмотрении',
  approved: 'Одобренные',
  rejected: 'Отклонённые',
  closed: 'Закрытые',
};
type State = keyof typeof tabs;
type Row = {
  id: string;
  createdAt: string;
  reason: string | null;
  listing: {
    id: string;
    title: string;
    imageUrl: string;
    status: string;
    deletedAt: string | null;
    owner: { id: string; nickname: string } | null;
  };
};

export default function PremiumQueue() {
  const [state, setState] = useState<State>('pending'),
    [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: Row[]; hasMore: boolean; pending: number }>();
  const [version, setVersion] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [reject, setReject] = useState(''),
    [reason, setReason] = useState('');
  useEffect(() => {
    const c = new AbortController();
    setData(undefined);
    setReject('');
    setReason('');
    fetch(queue + '?state=' + state + '&page=' + page, { signal: c.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!c.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!c.signal.aborted) setError('Не удалось загрузить очередь.');
      });
    return () => c.abort();
  }, [state, page, version]);
  async function decide(id: string, decision: 'approved' | 'rejected') {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(queue, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, decision, reason }),
      });
      if (!res.ok)
        throw Error(
          res.status === 409
            ? 'Заявка уже закрыта. Обновите очередь.'
            : 'Не удалось сохранить решение.',
        );
      window.dispatchEvent(new Event('premium-queue-updated'));
      if (data?.rows.length === 1 && page > 1) setPage(page - 1);
      setVersion((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function contact(ownerId: string) {
    setBusy(true);
    setError('');
    try {
      const me = await fetch('/api/v1/me');
      if (!me.ok) throw Error();
      const res = await fetch('/api/v1/me/conversations/biker', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': (await me.json()).csrfToken,
        },
        body: JSON.stringify({ bikerId: ownerId, source: 'directory' }),
      });
      if (!res.ok) throw Error();
      window.location.assign('/profile/messages/' + encodeURIComponent((await res.json()).id));
    } catch {
      setError('Не удалось открыть диалог.');
    } finally {
      setBusy(false);
    }
  }
  return h(
    Box,
    { p: 'xl', variant: 'white' },
    h(
      'header',
      {
        style: {
          display: 'grid',
          gap: 12,
          marginBottom: 20,
          paddingBottom: 16,
          borderBottom: '1px solid #e4e7eb',
        },
      },
      h(H2, { style: { margin: 0, fontSize: 24, lineHeight: 1.25 } }, 'Заявки на Premium'),
      h(
        'div',
        {
          role: 'group',
          'aria-label': 'Статус заявки',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap' },
        },
        ...Object.entries(tabs).map(([key, label]) =>
          h(
            Button,
            {
              key,
              'aria-pressed': state === key,
              style: { padding: '6px 12px', minHeight: 36 },
              variant: state === key ? 'primary' : 'light',
              disabled: busy,
              onClick: () => {
                setError('');
                setState(key as State);
                setPage(1);
              },
            },
            label + (key === 'pending' && data ? ' (' + data.pending + ')' : ''),
          ),
        ),
      ),
    ),
    error &&
      h(
        'p',
        { role: 'alert' },
        error,
        ' ',
        h(
          Button,
          {
            onClick: () => {
              setError('');
              setVersion((v) => v + 1);
            },
          },
          'Обновить',
        ),
      ),
    !data
      ? h('p', null, 'Загрузка…')
      : !data.rows.length
        ? h('p', null, 'Заявок нет.')
        : data.rows.map(({ id, createdAt, reason: previous, listing }) =>
            h(
              'article',
              {
                key: id,
                style: {
                  padding: '16px 0',
                  borderBottom: '1px solid #ddd',
                  display: 'flex',
                  gap: 16,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                },
              },
              h('img', {
                src: listing.imageUrl,
                alt: '',
                width: 80,
                height: 60,
                style: { objectFit: 'contain' },
              }),
              h(
                'div',
                { style: { flex: '1 1 200px' } },
                h(
                  'a',
                  {
                    href:
                      listing.status === 'published' && !listing.deletedAt
                        ? '/listings/' + encodeURIComponent(listing.id)
                        : '/admin/resources/Listing/records/' +
                          encodeURIComponent(listing.id) +
                          '/show',
                  },
                  listing.title,
                ),
                h(
                  'div',
                  null,
                  listing.owner &&
                    h(
                      Button,
                      {
                        size: 'sm',
                        disabled: busy,
                        onClick: () => void contact(listing.owner!.id),
                      },
                      listing.owner.nickname,
                    ),
                ),
                h('small', null, new Date(createdAt).toLocaleString('ru')),
                previous && h('p', null, previous),
              ),
              state === 'pending' &&
                (reject === id
                  ? h(
                      'form',
                      {
                        onSubmit: (e: React.FormEvent) => {
                          e.preventDefault();
                          void decide(id, 'rejected');
                        },
                      },
                      h('input', {
                        autoFocus: true,
                        required: true,
                        maxLength: 500,
                        placeholder: 'Причина отклонения',
                        'aria-label': 'Причина отклонения',
                        value: reason,
                        onChange: (e) => setReason(e.currentTarget.value),
                      }),
                      h(Button, { disabled: busy || !reason.trim(), type: 'submit' }, 'Отклонить'),
                      h(Button, { type: 'button', onClick: () => setReject('') }, 'Отмена'),
                    )
                  : h(
                      'div',
                      null,
                      h(
                        Button,
                        {
                          variant: 'primary',
                          disabled: busy,
                          onClick: () => void decide(id, 'approved'),
                        },
                        'Включить Premium',
                      ),
                      h(
                        Button,
                        {
                          disabled: busy,
                          onClick: () => {
                            setReason('');
                            setReject(id);
                          },
                        },
                        'Отклонить',
                      ),
                    )),
            ),
          ),
    page > 1 && h(Button, { disabled: busy, onClick: () => setPage(page - 1) }, 'Назад'),
    data?.hasMore && h(Button, { disabled: busy, onClick: () => setPage(page + 1) }, 'Далее'),
  );
}

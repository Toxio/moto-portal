import { createElement as h, useEffect, useState } from 'react';
import { Box, Button, H2 } from '@adminjs/design-system';

type Result = {
  rows: {
    id: string;
    reason: string;
    createdAt: string;
    peer?: { id: string; nickname: string };
    reporter?: { nickname: string };
    listing?: { id: string; title: string };
  }[];
  hasMore: boolean;
};
const queue = '/admin/report-queue';
export default function ReportPage() {
  const [kind, setKind] = useState('listing');
  const [reviewed, setReviewed] = useState(false),
    [page, setPage] = useState(1),
    [version, refresh] = useState(0);
  const [data, setData] = useState<Result>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError('');
    fetch(queue + '?kind=' + kind + '&reviewed=' + reviewed + '&page=' + page, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Не удалось загрузить жалобы.');
      });
    return () => controller.abort();
  }, [kind, reviewed, page, version]);
  async function resolve(id: string) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(queue, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, kind }),
      });
      if (!res.ok) throw Error();
      if (page > 1 && data?.rows.length === 1) setPage(page - 1);
      refresh((v) => v + 1);
    } catch {
      setError('Не удалось сохранить решение.');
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
      h(H2, { style: { margin: 0, fontSize: 24, lineHeight: 1.25 } }, 'Жалобы'),
      h(
        'select',
        {
          'aria-label': 'Тип жалоб',
          value: kind,
          disabled: busy,
          onChange: (e: { target: { value: string } }) => {
            setKind(e.target.value);
            setData(undefined);
            setPage(1);
          },
        },
        h('option', { value: 'listing' }, 'На объявления'),
        h('option', { value: 'user' }, 'На пользователей'),
      ),
      h(
        'div',
        {
          role: 'group',
          'aria-label': 'Статус жалобы',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap' },
        },
        ...[false, true].map((value) =>
          h(
            Button,
            {
              key: String(value),
              'aria-pressed': value === reviewed,
              style: { padding: '6px 12px', minHeight: 36 },
              variant: value === reviewed ? 'primary' : 'light',
              disabled: busy,
              onClick: () => {
                setReviewed(value);
                setPage(1);
              },
            },
            value ? 'Рассмотренные' : 'Новые',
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
        h(Button, { onClick: () => refresh((v) => v + 1) }, 'Обновить'),
      ),
    !data && !error && h('p', null, 'Загрузка…'),
    data?.rows.length === 0 &&
      h('p', null, reviewed ? 'Рассмотренных жалоб пока нет.' : 'Новых жалоб нет.'),
    ...(data?.rows.map((row) =>
      h(
        'article',
        { key: row.id, style: { padding: '16px 0', borderBottom: '1px solid #ddd' } },
        row.peer &&
          h(
            'p',
            null,
            'На пользователя ',
            row.peer.nickname,
            ' · ID ',
            row.peer.id,
            ' · От ',
            row.reporter?.nickname,
          ),
        row.listing &&
          h(
            'a',
            {
              href:
                '/admin/resources/Listing/records/' + encodeURIComponent(row.listing.id) + '/show',
            },
            row.listing.title,
          ),
        h('p', null, new Date(row.createdAt).toLocaleString('ru')),
        h(
          'p',
          { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '8px 0' } },
          row.reason,
        ),
        !reviewed &&
          h(Button, { disabled: busy, onClick: () => resolve(row.id) }, 'Отметить рассмотренной'),
      ),
    ) ?? []),
    page > 1 && h(Button, { disabled: busy, onClick: () => setPage(page - 1) }, 'Назад'),
    data?.hasMore && h(Button, { disabled: busy, onClick: () => setPage(page + 1) }, 'Далее'),
  );
}

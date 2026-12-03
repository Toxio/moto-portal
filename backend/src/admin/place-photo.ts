import { createElement as h, useRef, useState } from 'react';
import type { EditPropertyProps } from 'adminjs';

export default function PlacePhoto({ record, property, onChange }: EditPropertyProps) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const url = record.params[property.path];
  async function upload(file: File) {
    const field = input.current!;
    setError('');
    setBusy(true);
    field.setCustomValidity('Дождитесь загрузки фото.');
    try {
      if (file.size > 4 * 1024 * 1024) throw Error('Выберите фото до 4 МБ.');
      const me = await fetch('/api/v1/me', { cache: 'no-store' });
      if (!me.ok) throw Error('Обновите страницу и войдите в аккаунт.');
      const { csrfToken } = await me.json();
      const path = '/api/v1/event-photos/' + crypto.randomUUID();
      const res = await fetch(path, {
        method: 'PUT',
        headers: { 'Content-Type': file.type, 'X-CSRF-Token': csrfToken },
        body: file,
      });
      if (!res.ok) throw Error('Не удалось загрузить фото. Выберите JPEG, PNG или WebP.');
      onChange(property.path, path);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Повторите загрузку.');
    } finally {
      field.value = '';
      field.setCustomValidity('');
      setBusy(false);
    }
  }
  return h(
    'div',
    { style: { marginBottom: 24, display: 'grid', gap: 8, justifyItems: 'start' } },
    h('label', { htmlFor: 'place-photo-file' }, 'Фото места (необязательно)'),
    url &&
      h('img', {
        src: url,
        alt: 'Фото места',
        style: { maxWidth: 220, maxHeight: 140, objectFit: 'contain' },
      }),
    h('input', {
      id: 'place-photo-file',
      ref: input,
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp',
      onClick: (e: React.MouseEvent) => {
        if (busy) e.preventDefault();
      },
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (f && !busy) void upload(f);
      },
    }),
    h('small', null, busy ? 'Загрузка…' : 'JPEG, PNG или WebP, до 4 МБ.'),
    url &&
      h(
        'button',
        { type: 'button', disabled: busy, onClick: () => onChange(property.path, '') },
        'Убрать фото',
      ),
    (error || record.errors[property.path]) &&
      h('span', { role: 'alert' }, error || record.errors[property.path].message),
  );
}

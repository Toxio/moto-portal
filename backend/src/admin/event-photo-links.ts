import { createElement as h } from 'react';
import { flat, type ShowPropertyProps } from 'adminjs';

export default function EventPhotoLinks({ property, record }: ShowPropertyProps) {
  const value: unknown = flat.get(record.params, property.path);
  const links = (Array.isArray(value) ? value : [value]).filter(
    (v): v is string =>
      typeof v === 'string' && /^(?:https:\/\/|\/api\/v1\/event-photos\/[a-f\d-]{36}$)/i.test(v),
  );
  return h(
    'section',
    { style: { marginBottom: 24 } },
    h('strong', null, property.path === 'imageUrl' ? 'Обложка' : 'Галерея'),
    h(
      'div',
      { style: { display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 } },
      links.length
        ? links.map((url, i) =>
            h(
              'a',
              { key: i, href: url, target: '_blank', rel: 'noopener noreferrer' },
              url.startsWith('/')
                ? h('img', {
                    src: url,
                    alt: 'Открыть фото ' + (i + 1),
                    loading: 'lazy',
                    style: { width: 140, height: 104, objectFit: 'scale-down' },
                  })
                : 'Открыть фото ' + (i + 1),
            ),
          )
        : '—',
    ),
  );
}

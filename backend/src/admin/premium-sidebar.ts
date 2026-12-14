import { createElement as h, useEffect, useState } from 'react';
import { Navigation } from '@adminjs/design-system';
import { useLocation } from 'react-router-dom';

export default function PremiumSidebar() {
  const [count, setCount] = useState<number>();
  const { pathname } = useLocation();
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const res = await fetch('/admin/premium-queue?countOnly=true', {
          signal: controller.signal,
        });
        if (res.ok) setCount((await res.json()).pending);
      } catch {
        /* The queue link remains available when the counter is offline. */
      }
    }
    void refresh();
    window.addEventListener('premium-queue-updated', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('premium-queue-updated', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [pathname]);
  const href = '/admin/pages/Premium';
  return h(Navigation, {
    label: 'Модерация',
    elements: [
      {
        id: 'Premium',
        label: 'Заявки на Premium' + (count ? ' (' + count + ')' : ''),
        icon: 'Star',
        href,
        isSelected: pathname === href,
      },
      { id: 'Forum', label: 'Модерация форума', icon: 'MessageSquare', href: '/forum/moderation' },
      {
        id: 'Reports',
        label: 'Жалобы',
        icon: 'Flag',
        href: '/admin/pages/Reports',
        isSelected: pathname === '/admin/pages/Reports',
      },
    ],
  });
}

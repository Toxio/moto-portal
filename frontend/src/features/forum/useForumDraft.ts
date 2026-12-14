import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';

type Draft = { title: string; body: string; photo?: string };
const empty: Draft = { title: '', body: '' };

function restore(key: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || '{}');
    return {
      title: typeof saved?.title === 'string' ? saved.title : '',
      body: typeof saved?.body === 'string' ? saved.body : '',
      photo: sessionStorage.getItem(key + ':photo') || undefined,
    };
  } catch {
    return empty;
  }
}

function hasDraft(draft: Draft) {
  return Boolean(draft.title || draft.body || draft.photo);
}

export function useForumDraft(key: string) {
  const [draft, setDraft] = useState(() => restore(key));
  const current = useRef(draft);
  const [preparing, setPreparing] = useState(false);
  const dirty = hasDraft(draft) || preparing;
  const blocker = useBlocker(() => hasDraft(current.current) || preparing);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function update(patch: Partial<Draft>) {
    const next = { ...current.current, ...patch };
    current.current = next;
    setDraft(next);
    try {
      if ('title' in patch || 'body' in patch) {
        if (next.title || next.body)
          sessionStorage.setItem(key, JSON.stringify({ title: next.title, body: next.body }));
        else sessionStorage.removeItem(key);
      }
      if ('photo' in patch) {
        sessionStorage.removeItem(key + ':photo');
        if (next.photo) sessionStorage.setItem(key + ':photo', next.photo);
      }
    } catch {
      // The live editor and navigation guard also work when tab storage is full or disabled.
    }
  }

  return {
    draft,
    dirty,
    update,
    preparing,
    setPreparing,
    blocker,
    clear: () => update({ ...empty, photo: undefined }),
  };
}

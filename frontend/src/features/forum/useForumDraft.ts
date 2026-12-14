import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';

type Draft = { title: string; body: string; photo?: string };
const empty: Draft = { title: '', body: '' };

function restore(key: string, initial: Draft): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || '{}');
    return {
      title: typeof saved?.title === 'string' ? saved.title : initial.title,
      body: typeof saved?.body === 'string' ? saved.body : initial.body,
      photo: (sessionStorage.getItem(key + ':photo') ?? initial.photo) || undefined,
    };
  } catch {
    return initial;
  }
}

function differs(draft: Draft, initial: Draft) {
  return (
    draft.title !== initial.title || draft.body !== initial.body || draft.photo !== initial.photo
  );
}

export function useForumDraft(key: string, initial: Draft = empty) {
  const [draft, setDraft] = useState(() => restore(key, initial));
  const current = useRef(draft);
  const [preparing, setPreparing] = useState(false);
  const dirty = differs(draft, initial) || preparing;
  const blocker = useBlocker(() => differs(current.current, initial) || preparing);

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
        if (next.title !== initial.title || next.body !== initial.body)
          sessionStorage.setItem(key, JSON.stringify({ title: next.title, body: next.body }));
        else sessionStorage.removeItem(key);
      }
      if ('photo' in patch) {
        sessionStorage.removeItem(key + ':photo');
        if (next.photo !== initial.photo) sessionStorage.setItem(key + ':photo', next.photo ?? '');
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
    clear: () => update({ ...initial, photo: initial.photo }),
  };
}

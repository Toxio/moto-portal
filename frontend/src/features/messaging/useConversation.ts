import { useCallback, useEffect, useRef, useState } from 'react';
import { requestJson } from '@/lib/api';
import { historyPage, type Conversation, type Message } from './api';
import { usePolling } from './usePolling';

export function useConversation(id: string) {
  const [conversation, setConversation] = useState<Conversation>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const latestRead = useRef<string>();
  const newestIncoming = useRef(0);
  const acknowledged = useRef(0);
  const olderRequest = useRef<AbortController | null>(null);

  const merge = useCallback((incoming: Message[]) => {
    if (!incoming.length) return;
    setMessages((previous) => {
      const all = new Map(previous.map((m) => [m.id, m]));
      for (const message of incoming) all.set(message.id, message);
      return [...all.values()].sort((a, b) => a.sequence - b.sequence);
    });
  }, []);

  const read = useCallback(
    async (signal: AbortSignal) => {
      let after = latestRead.current;
      do {
        const page = await historyPage(id, after ? { after } : {}, signal);
        if (signal.aborted) return;
        setConversation(page.conversation);
        merge(page.items);
        for (const message of page.items)
          if (message.senderId === page.conversation.otherUser.id)
            newestIncoming.current = Math.max(newestIncoming.current, message.sequence);

        if (!after) setOlderCursor(page.nextCursor);
        latestRead.current = page.items.at(-1)?.id ?? after;
        // The cursor on the initial page points backwards. Subsequent polls catch up forwards.
        after = after && page.nextCursor ? latestRead.current : undefined;
      } while (after && !signal.aborted);
      if (!document.hidden && newestIncoming.current > acknowledged.current && !signal.aborted) {
        const sequence = newestIncoming.current;
        await requestJson('/api/v1/me/conversations/' + encodeURIComponent(id) + '/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sequence }),
          signal,
        });
        acknowledged.current = sequence;
        window.dispatchEvent(new Event('la-moto:messages-read'));
      }
    },
    [id, merge],
  );
  const { error, refresh } = usePolling(read);

  useEffect(() => () => olderRequest.current?.abort(), []);
  async function loadOlder() {
    if (!olderCursor || olderRequest.current) return;
    const controller = new AbortController();
    olderRequest.current = controller;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const page = await historyPage(id, { cursor: olderCursor }, controller.signal);
      if (controller.signal.aborted) return;
      merge(page.items);
      setOlderCursor(page.nextCursor);
    } catch {
      if (!controller.signal.aborted) setOlderError(true);
    } finally {
      olderRequest.current = null;
      if (!controller.signal.aborted) setLoadingOlder(false);
    }
  }
  return {
    conversation,
    messages,
    loadingOlder,
    olderError,
    olderCursor,
    loadOlder,
    error,
    refresh,
    merge,
  };
}

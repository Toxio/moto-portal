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
  const revision = useRef<number>();
  const oldest = useRef(Infinity);
  const latestSequence = useRef(0);
  const acknowledged = useRef(0);
  const olderRequest = useRef<AbortController | null>(null);

  const merge = useCallback((incoming: Message[]) => {
    if (!incoming.length) return;
    setMessages((previous) => {
      const all = new Map(previous.map((m) => [m.id, m]));
      for (const message of incoming) {
        if ((all.get(message.id)?.revision ?? -1) <= message.revision) all.set(message.id, message);
      }
      return [...all.values()].sort((a, b) => a.sequence - b.sequence);
    });
  }, []);

  const read = useCallback(
    async (signal: AbortSignal) => {
      for (;;) {
        const since = revision.current;
        const page = await historyPage(
          id,
          since === undefined ? {} : { since: String(since) },
          signal,
        );
        if (signal.aborted) return;
        setConversation(page.conversation);
        if (since === undefined) {
          setOlderCursor(page.nextCursor);
          oldest.current = page.items[0]?.sequence ?? 1;
        }
        merge(page.items.filter((message) => message.sequence >= oldest.current));
        latestSequence.current = page.conversation.lastMessage?.sequence ?? 0;

        if (since === undefined || !page.nextCursor) {
          revision.current = page.conversation.revision;
          break;
        }
        revision.current = page.items[page.items.length - 1].revision;
      }
      if (!document.hidden && latestSequence.current > acknowledged.current && !signal.aborted) {
        const sequence = latestSequence.current;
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
  const { error, refresh } = usePolling(read, 5000, 5000, id);

  useEffect(() => () => olderRequest.current?.abort(), []);
  async function loadOlder() {
    if (!olderCursor || olderRequest.current) return;
    const controller = new AbortController();
    olderRequest.current = controller;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      let page;
      do {
        page = await historyPage(id, { cursor: olderCursor }, controller.signal);
        if (controller.signal.aborted) return;
      } while (page.conversation.revision < (revision.current ?? 0));
      oldest.current = page.items[0]?.sequence ?? oldest.current;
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
    messages: messages.filter((m) => m.sequence > (conversation?.clearedThrough ?? -1)),
    loadingOlder,
    olderError,
    olderCursor: oldest.current > (conversation?.clearedThrough ?? -1) + 1 ? olderCursor : null,
    loadOlder,
    error,
    refresh,
    merge,
  };
}

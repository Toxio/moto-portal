import type { roomMessagesPath } from './communityRooms';
import { requestJson, type ResponseBody } from '@/lib/api';

const changes = new EventTarget();
const community = new EventTarget();
type CommunityMessage = ResponseBody<typeof roomMessagesPath>['items'][number];
export function onCommunityMessage(receive: (message: CommunityMessage) => void) {
  const listener = (event: Event) => receive((event as CustomEvent<CommunityMessage>).detail);
  community.addEventListener('message', listener);
  return () => community.removeEventListener('message', listener);
}
let subscribers = 0;
let communitySocket: WebSocket | undefined;
let subscribed = false;
export const communityLiveConnected = () => subscribed;

export function watchCommunity(refresh: () => void) {
  community.addEventListener('change', refresh);
  if (++subscribers === 1 && communitySocket?.readyState === WebSocket.OPEN)
    communitySocket.send('community:join');
  return () => {
    community.removeEventListener('change', refresh);
    if (--subscribers === 0) {
      subscribed = false;
      if (communitySocket?.readyState === WebSocket.OPEN) communitySocket.send('community:leave');
    }
  };
}

let connected = false;
export const chatLiveConnected = () => connected;

export function onChatChange(scope: string, refresh: () => void) {
  const receive = (event: Event) => {
    const change = (event as CustomEvent<{ chatId: string; kind: string } | null>).detail;
    if (!change || scope === 'all' || (change.kind !== 'read' && scope === change.chatId))
      refresh();
  };
  changes.addEventListener('change', receive);
  return () => changes.removeEventListener('change', receive);
}

// One connection serves the inbox, unread badge and open conversation in this tab.
export function connectChatLive(userId: string) {
  let socket: WebSocket | undefined;
  let attempt: AbortController | undefined;
  let retry: number | undefined;
  let watchdog: number | undefined;
  let hiddenTimer: number | undefined;
  let backoff = 1000;
  let stopped = false;

  function status(value: boolean) {
    if (!value) {
      communitySocket = undefined;
      if (subscribed) {
        subscribed = false;
        community.dispatchEvent(new Event('change'));
      }
    }
    if (connected === value) return;
    connected = value;
    changes.dispatchEvent(new CustomEvent('change'));
  }
  function disconnect() {
    window.clearTimeout(hiddenTimer);
    window.clearTimeout(retry);
    window.clearTimeout(watchdog);
    attempt?.abort();
    attempt = undefined;
    const old = socket;
    socket = undefined;
    old?.close();
    status(false);
  }
  function schedule() {
    if (stopped || document.hidden || !navigator.onLine) return;
    retry = window.setTimeout(connect, backoff + Math.random() * 500);
    backoff = Math.min(backoff * 2, 60000);
  }
  async function connect() {
    if (stopped || document.hidden || !navigator.onLine || attempt || socket) return;
    attempt = new AbortController();
    const { signal } = attempt;
    try {
      const { ticket, endpoint } = await requestJson<{ ticket: string; endpoint: string }>(
        '/api/v1/me/chat-live/ticket',
        { method: 'POST', signal },
      );
      if (signal.aborted) return;
      const url = new URL(endpoint, location.href);
      if (url.protocol === 'https:') url.protocol = 'wss:';
      if (url.protocol === 'http:') url.protocol = 'ws:';
      const ws = new WebSocket(url);
      socket = ws;
      const arm = (ms: number) => {
        window.clearTimeout(watchdog);
        watchdog = window.setTimeout(() => ws.close(), ms);
      };
      arm(10000);
      ws.onopen = () => {
        if (socket === ws) ws.send(ticket);
      };
      ws.onmessage = ({ data }) => {
        if (socket !== ws) return;
        arm(65000);
        if (data === 'heartbeat') return;
        try {
          const event = JSON.parse(data);
          if (event.ready === userId) {
            backoff = 1000;
            status(true);
            if (event.communityLive) {
              communitySocket = ws;
              if (subscribers) ws.send('community:join');
            }
          } else if (connected && event.community === 'subscribed') {
            subscribed = subscribers > 0;
            if (subscribed) community.dispatchEvent(new Event('change'));
          } else if (connected && event.community === 'changed') {
            if (subscribed) {
              if (event.message)
                community.dispatchEvent(new CustomEvent('message', { detail: event.message }));
              else community.dispatchEvent(new Event('change'));
            }
          } else if (connected && typeof event.chatId === 'string') {
            changes.dispatchEvent(new CustomEvent('change', { detail: event }));
          } else ws.close();
        } catch {
          ws.close();
        }
      };
      ws.onclose = () => {
        if (socket !== ws) return;
        socket = undefined;
        window.clearTimeout(watchdog);
        status(false);
        schedule();
      };
    } catch {
      if (!signal.aborted) schedule();
    } finally {
      if (!signal.aborted) attempt = undefined;
    }
  }
  function resume() {
    window.clearTimeout(retry);
    window.clearTimeout(hiddenTimer);
    if (!navigator.onLine) disconnect();
    else if (document.hidden) hiddenTimer = window.setTimeout(disconnect, 15_000);
    else void connect();
  }
  function restored(event: PageTransitionEvent) {
    if (event.persisted) resume();
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('pagehide', disconnect);
  window.addEventListener('pageshow', restored);
  window.addEventListener('online', resume);
  window.addEventListener('offline', resume);
  void connect();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('pagehide', disconnect);
    window.removeEventListener('pageshow', restored);
    window.removeEventListener('online', resume);
    window.removeEventListener('offline', resume);
    disconnect();
  };
}

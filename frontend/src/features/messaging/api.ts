import type { paths } from '@/generated/api';
import { getJson, requestJson, type ResponseBody } from '@/lib/api';

const inboxPath = '/api/v1/me/conversations';
const historyPath = '/api/v1/me/conversations/{id}/messages';
export type Conversation = ResponseBody<typeof inboxPath>['items'][number];
export type Message = ResponseBody<typeof historyPath>['items'][number];
type MessageInput = paths[typeof historyPath]['post']['requestBody']['content']['application/json'];

export function openConversation(
  target: { listingId: string } | { bikerId: string },
  signal: AbortSignal,
) {
  return requestJson<Conversation>('bikerId' in target ? inboxPath + '/biker' : inboxPath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(target),
    signal,
  });
}

export function inboxPage(cursor: string, signal: AbortSignal) {
  return getJson(inboxPath, signal, new URLSearchParams(cursor ? { cursor } : {}).toString());
}

export function historyPage(
  id: string,
  query: { after?: string; cursor?: string },
  signal: AbortSignal,
) {
  return getJson(historyPath, signal, new URLSearchParams(query).toString(), id);
}

export function sendMessage(id: string, input: MessageInput) {
  return requestJson<Message>(historyPath.replace('{id}', encodeURIComponent(id)), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export const conversationUrl = (id: string) => '/profile/messages/' + encodeURIComponent(id);
export const messageDate = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

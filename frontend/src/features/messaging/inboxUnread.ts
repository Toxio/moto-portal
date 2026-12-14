export type InboxUnreadEvent = { userId: string; count: number };
declare global {
  interface WindowEventMap {
    'la-moto:inbox-unread': CustomEvent<InboxUnreadEvent>;
  }
}

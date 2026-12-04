export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

const DISMISS_KEY = 'la-moto-pwa-dismissed-at';
const DISMISS_DAYS = 7;

export function isStandalonePwa(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isMobileDevice(): boolean {
  return window.matchMedia('(max-width: 768px), (pointer: coarse)').matches;
}

export function isIosDevice(): boolean {
  return /iPad|iPhone|iPod/.test(window.navigator.userAgent);
}

export function isIosSafari(): boolean {
  if (!isIosDevice()) return false;
  return !/(CriOS|FxiOS|OPiOS|EdgiOS)/.test(window.navigator.userAgent);
}

export function wasInstallPromptDismissed(): boolean {
  const raw = localStorage.getItem(DISMISS_KEY);
  if (!raw) return false;

  const dismissedAt = Number(raw);
  if (Number.isNaN(dismissedAt)) return false;

  const ms = DISMISS_DAYS * 24 * 60 * 60 * 1000;
  return Date.now() - dismissedAt < ms;
}

export function dismissInstallPrompt(): void {
  localStorage.setItem(DISMISS_KEY, String(Date.now()));
}

// Keep only the last confirmed count in memory so an iOS permission grant can
// replay it immediately, even if the user goes Home before the next poll.
let lastUnreadCount: number | undefined;

export async function applyUnreadAppBadge() {
  if (lastUnreadCount === undefined || typeof navigator.setAppBadge !== 'function') return;
  if (lastUnreadCount === 0 && typeof navigator.clearAppBadge === 'function')
    await navigator.clearAppBadge();
  else await navigator.setAppBadge(lastUnreadCount);
}

export function syncUnreadAppBadge(count: number) {
  lastUnreadCount = count;
  // A denied OS permission must not interrupt polling in the header.
  void applyUnreadAppBadge().catch(() => {});
}

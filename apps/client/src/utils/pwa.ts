import { Platform } from 'react-native';

/**
 * Registers the ChaosHQ Service Worker on web for offline shell caching
 * and PWA installability.
 */
export function registerServiceWorker(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration errors in restricted or embedded iframes
    });
  });
}

/**
 * Updates the installed PWA home-screen app badge with the current count
 * of waiting Inbox items (no-op on browsers that don't support Badging API).
 */
export function syncAppBadge(pendingCount: number): void {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (pendingCount > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(pendingCount);
    } else if (pendingCount === 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge();
    }
  } catch {
    // Ignore unsupported platform errors
  }
}

/**
 * Shares a schedule summary via the native mobile Share Sheet when available,
 * falling back cleanly to copying to the clipboard on desktop browsers.
 */
export async function shareOrCopyText(params: {
  title: string;
  text: string;
}): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') {
    return 'failed';
  }

  const isTouchMobile =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  if (isTouchMobile && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: params.title, text: params.text });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard if share failed
    }
  }

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(params.text);
      return 'copied';
    } catch {
      return 'failed';
    }
  }

  return 'failed';
}

import { Platform } from 'react-native';

export type PushStatus = 'unsupported' | 'needs_ios_install' | 'default' | 'granted' | 'denied';

export function getPushNotificationStatus(isIOSNotInstalled: boolean): PushStatus {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'unsupported';
  if (isIOSNotInstalled) return 'needs_ios_install';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  return Notification.permission as PushStatus;
}

/**
 * Requests browser notification permission and, when available, saves the
 * Web Push subscription endpoint to the Go backend for Heads-Up alerts.
 */
export async function enableHeadsUpAlerts(idToken?: string): Promise<{
  status: PushStatus;
  subscribed: boolean;
}> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) {
    return { status: 'unsupported', subscribed: false };
  }

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    return { status: perm as PushStatus, subscribed: false };
  }

  let subscribed = false;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg && 'pushManager' in reg) {
      let sub = await reg.pushManager.getSubscription();
      const vapidKey = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY || '';
      if (!sub && vapidKey) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }
      if (sub && idToken) {
        const json = sub.toJSON();
        const res = await fetch('/v1/reminders/push-subscription', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            endpoint: json.endpoint || '',
            p256dh: json.keys?.p256dh || '',
            auth: json.keys?.auth || '',
            userAgent: navigator.userAgent,
          }),
        });
        subscribed = res.ok;
      }
    }
  } catch {
    // Permission is still granted even if pushManager VAPID isn't configured yet
  }

  return { status: 'granted', subscribed };
}

/**
 * Sends a local test Heads-Up notification via the active Service Worker so
 * parents can immediately verify notifications and deep-linking work on their device.
 */
export async function sendTestHeadsUpNotification(): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification('ChaosHQ Heads-Up', {
        body: 'Alerts are on! Tap this notice anytime to jump straight into your Inbox.',
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        data: { targetMode: 'triage', targetDate: '' },
      });
      return true;
    }
    new Notification('ChaosHQ Heads-Up', {
      body: 'Alerts are on! You will only hear from us when something needs your attention.',
      icon: '/icon-192.png',
    });
    return true;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

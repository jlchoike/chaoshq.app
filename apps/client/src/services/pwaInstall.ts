export type InstallMode = 'installed' | 'native_prompt' | 'ios_safari' | 'desktop_manual';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface InstallInstructions {
  headline: string;
  subtitle: string;
  ctaLabel: string;
  steps: { icon: string; text: string }[];
}

const DISMISS_KEY = 'chaoshq_install_banner_dismissed_v1';

/**
 * Classifies how the current browser/device should install ChaosHQ so users
 * always see either a 1-tap native install button or exact steps for their device.
 */
export function detectInstallMode(params: {
  userAgent: string;
  isStandalone: boolean;
  hasDeferredPrompt: boolean;
}): InstallMode {
  if (params.isStandalone) return 'installed';
  if (params.hasDeferredPrompt) return 'native_prompt';

  const ua = params.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && ua.includes('mobile'));
  if (isIOS) return 'ios_safari';

  return 'desktop_manual';
}

export function getInstallInstructions(mode: InstallMode): InstallInstructions {
  switch (mode) {
    case 'native_prompt':
      return {
        headline: 'Add ChaosHQ to your home screen',
        subtitle: 'One tap installs ChaosHQ as a fast, full-screen app with offline support — no app store needed.',
        ctaLabel: 'Install ChaosHQ Now',
        steps: [
          { icon: 'phone-portrait-outline', text: 'Opens full-screen with no browser address bar.' },
          { icon: 'cloud-offline-outline', text: 'Works offline in school pickup lines and dead-zone gyms.' },
          { icon: 'notifications-outline', text: 'Shows your waiting Inbox count on the home screen icon.' },
        ],
      };
    case 'ios_safari':
      return {
        headline: 'Add ChaosHQ to your iPhone or iPad',
        subtitle: 'Takes 5 seconds in Safari — gives you a full-screen app icon and offline access.',
        ctaLabel: 'Got it',
        steps: [
          { icon: 'share-outline', text: 'Tap the Share icon at the bottom (or top) of Safari.' },
          { icon: 'add-circle-outline', text: 'Scroll down and tap "Add to Home Screen".' },
          { icon: 'checkmark-circle-outline', text: 'Tap "Add" — ChaosHQ will appear right on your home screen.' },
        ],
      };
    case 'installed':
      return {
        headline: 'ChaosHQ is installed!',
        subtitle: 'You are already running ChaosHQ in app mode.',
        ctaLabel: 'Done',
        steps: [],
      };
    default:
      return {
        headline: 'Install ChaosHQ on this device',
        subtitle: 'Keep ChaosHQ one click away in your dock, taskbar, or home screen.',
        ctaLabel: 'Got it',
        steps: [
          { icon: 'download-outline', text: 'In Chrome or Edge: click the install icon in the right side of the address bar.' },
          { icon: 'apps-outline', text: 'In Safari on Mac: click File → Add to Dock.' },
          { icon: 'cloud-offline-outline', text: 'Once installed, your family schedule opens in its own window and works offline.' },
        ],
      };
  }
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  const mqStandalone =
    typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return Boolean(mqStandalone || nav.standalone === true);
}

export function isInstallBannerDismissed(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissInstallBanner(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // ignore storage errors in private browsing
  }
}

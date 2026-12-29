import { describe, expect, it } from 'bun:test';
import { detectInstallMode, getInstallInstructions } from './pwaInstall';

describe('pwaInstall service', () => {
  it('returns installed when running in standalone mode regardless of browser', () => {
    expect(
      detectInstallMode({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        isStandalone: true,
        hasDeferredPrompt: true,
      })
    ).toBe('installed');
  });

  it('prefers native_prompt when beforeinstallprompt is captured', () => {
    expect(
      detectInstallMode({
        userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130.0',
        isStandalone: false,
        hasDeferredPrompt: true,
      })
    ).toBe('native_prompt');
  });

  it('detects iOS Safari and provides 3 clear Add to Home Screen steps', () => {
    const mode = detectInstallMode({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
      isStandalone: false,
      hasDeferredPrompt: false,
    });
    expect(mode).toBe('ios_safari');
    const instructions = getInstallInstructions(mode);
    expect(instructions.steps.length).toBe(3);
    expect(instructions.steps[1].text).toContain('Add to Home Screen');
  });

  it('falls back to desktop_manual when no native prompt on desktop browsers', () => {
    const mode = detectInstallMode({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15',
      isStandalone: false,
      hasDeferredPrompt: false,
    });
    expect(mode).toBe('desktop_manual');
    expect(getInstallInstructions(mode).steps.length).toBeGreaterThanOrEqual(2);
  });
});

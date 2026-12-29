import { afterEach, describe, expect, test } from 'bun:test';
import {
  __resetGoogleAuthForTests,
  getAccessToken,
  isGoogleClientIdConfigured,
  loadGoogleClientId,
  resolveGoogleClientId,
} from './googleAuth';

const originalFetch = globalThis.fetch;
const originalWindow = (globalThis as { window?: unknown }).window;
const originalEnv = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;

afterEach(() => {
  __resetGoogleAuthForTests();
  globalThis.fetch = originalFetch;
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
  if (originalEnv === undefined) {
    delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  } else {
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = originalEnv;
  }
});

describe('googleAuth runtime config resolution', () => {
  test('loads googleClientId from /v1/config when build-time env var is unset', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    let fetchCalls = 0;
    globalThis.fetch = (async (url: string | URL | Request) => {
      fetchCalls += 1;
      expect(String(url)).toBe('/v1/config');
      return new Response(
        JSON.stringify({ googleClientId: '1234567890-abc.apps.googleusercontent.com' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    expect(isGoogleClientIdConfigured()).toBe(false);
    const id = await loadGoogleClientId();
    expect(id).toBe('1234567890-abc.apps.googleusercontent.com');
    expect(resolveGoogleClientId()).toBe('1234567890-abc.apps.googleusercontent.com');
    expect(isGoogleClientIdConfigured()).toBe(true);

    // Subsequent calls use cached value without refetching
    const idAgain = await loadGoogleClientId();
    expect(idAgain).toBe('1234567890-abc.apps.googleusercontent.com');
    expect(fetchCalls).toBe(1);
  });

  test('reports missing client ID clearly when both env and /v1/config are empty', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ googleClientId: '' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;

    await expect(getAccessToken({ interactive: true })).rejects.toThrow(
      'Google Workspace OAuth Client ID is not configured yet'
    );
  });

  test('distinguishes GSI script not loaded from missing client ID', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ googleClientId: '1234567890-abc.apps.googleusercontent.com' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as unknown as typeof fetch;

    (globalThis as { window?: unknown }).window = {};
    await expect(getAccessToken({ interactive: true })).rejects.toThrow(
      'Google Sign-In is still loading or blocked by your browser'
    );
  });
});

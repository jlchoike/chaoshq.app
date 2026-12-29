import { describe, expect, it } from 'bun:test';
import { buildMailtoUri, buildSmsUri, isIOSUserAgent } from './smsUri';

describe('pwa SMS URI builder', () => {
  it('detects iPhone and iPadOS user agents cleanly', () => {
    expect(isIOSUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(true);
    expect(isIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIOSUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe(false);
  });

  it('builds iOS single, group, and open-recipient SMS URIs', () => {
    expect(buildSmsUri([], 'Join Carpool!', true)).toBe('sms:&body=Join%20Carpool!');
    expect(buildSmsUri(['+13135550199'], 'Join Carpool!', true)).toBe(
      'sms:+13135550199&body=Join%20Carpool!'
    );
    expect(buildSmsUri(['+13135550199', '+12485550123'], 'Join Carpool!', true)).toBe(
      'sms://open?addresses=+13135550199,+12485550123&body=Join%20Carpool!'
    );
  });

  it('builds Android SMS URIs with ?body= delimiter', () => {
    expect(buildSmsUri([], 'Join Carpool!', false)).toBe('sms:?body=Join%20Carpool!');
    expect(buildSmsUri(['+13135550199', '+12485550123'], 'Join Carpool!', false)).toBe(
      'sms:+13135550199,+12485550123?body=Join%20Carpool!'
    );
  });

  it('builds open-recipient and addressed mailto URIs', () => {
    expect(buildMailtoUri([], 'School Carpool', 'Join here: https://example.com')).toBe(
      'mailto:?subject=School%20Carpool&body=Join%20here%3A%20https%3A%2F%2Fexample.com'
    );
    expect(buildMailtoUri(['sarah@example.com'], 'Carpool', 'Hello')).toBe(
      'mailto:sarah@example.com?subject=Carpool&body=Hello'
    );
  });
});

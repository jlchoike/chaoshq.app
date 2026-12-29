/**
 * Pure cross-platform SMS URI builders (zero React Native runtime imports so
 * they can be unit-tested cleanly in Bun/Node).
 */
export function isIOSUserAgent(ua: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return true;
  return false;
}

/**
 * Builds a platform-exact SMS URI so both iPhone (Apple Messages) and Android
 * (Google Messages) pre-fill recipients and message body reliably.
 */
export function buildSmsUri(phones: string[], body: string, isIOS: boolean): string {
  const cleaned = phones.map((p) => p.trim()).filter(Boolean);
  const encoded = encodeURIComponent(body.trim());
  if (isIOS) {
    if (cleaned.length === 0) return `sms:&body=${encoded}`;
    if (cleaned.length === 1) return `sms:${cleaned[0]}&body=${encoded}`;
    return `sms://open?addresses=${cleaned.join(',')}&body=${encoded}`;
  }
  if (cleaned.length === 0) return `sms:?body=${encoded}`;
  return `sms:${cleaned.join(',')}?body=${encoded}`;
}

/**
 * Builds a standards-compliant mailto: URI so iOS Mail, Gmail, and desktop
 * email apps open a pre-filled draft. Leaving recipients empty lets the user
 * pick contacts directly from their default email app.
 */
export function buildMailtoUri(
  recipients: string[],
  subject: string,
  body: string
): string {
  const cleaned = recipients.map((r) => r.trim()).filter(Boolean);
  const params: string[] = [];
  if (subject.trim()) params.push(`subject=${encodeURIComponent(subject.trim())}`);
  if (body.trim()) params.push(`body=${encodeURIComponent(body.trim())}`);
  const query = params.length > 0 ? `?${params.join('&')}` : '';
  return `mailto:${cleaned.join(',')}${query}`;
}


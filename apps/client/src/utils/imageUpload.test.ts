import { describe, expect, it } from 'bun:test';
import { stripDataUrlPrefix } from './imageUpload';

describe('imageUpload helpers', () => {
  it('strips base64 data URL prefix cleanly', () => {
    expect(stripDataUrlPrefix('data:image/jpeg;base64,abc123==')).toBe('abc123==');
    expect(stripDataUrlPrefix('rawbase64payload')).toBe('rawbase64payload');
  });
});

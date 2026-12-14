import { describe, expect, it } from 'vitest';
import { isOriginAllowed, normalizeOrigin } from './origin.js';

describe('normalizeOrigin', () => {
  it('returns the origin as a browser writes it', () => {
    expect(normalizeOrigin('http://localhost:5173')).toBe('http://localhost:5173');
    expect(normalizeOrigin('https://Play.Example.com')).toBe('https://play.example.com');
  });

  it('accepts one trailing slash and drops the default port', () => {
    expect(normalizeOrigin('http://localhost:5173/')).toBe('http://localhost:5173');
    expect(normalizeOrigin('http://example.com:80')).toBe('http://example.com');
    expect(normalizeOrigin('https://example.com:443/')).toBe('https://example.com');
  });

  it('keeps an IPv6 host in brackets', () => {
    expect(normalizeOrigin('http://[::1]:5173')).toBe('http://[::1]:5173');
  });

  it.each([
    '',
    '*',
    'null',
    'localhost:5173',
    'ftp://example.com',
    'ws://example.com',
    'file:///tmp/x',
    'http://example.com/app',
    'http://example.com//',
    'http://example.com?x=1',
    'http://example.com#top',
    'http://user@example.com',
    'http://user:pass@example.com',
    'http://',
    'not a url',
  ])('returns undefined for %j', (value) => {
    expect(normalizeOrigin(value)).toBeUndefined();
  });
});

describe('isOriginAllowed', () => {
  const allowed = ['http://localhost:5173', 'https://play.example.com'];

  it('allows an origin that is on the list', () => {
    expect(isOriginAllowed('http://localhost:5173', allowed)).toBe(true);
    expect(isOriginAllowed('https://play.example.com', allowed)).toBe(true);
  });

  it('allows a request with no Origin header: only a browser can be tricked into a cross-site request, and it always sends one', () => {
    expect(isOriginAllowed(undefined, allowed)).toBe(true);
  });

  it('refuses an origin that differs in scheme, host or port', () => {
    expect(isOriginAllowed('https://localhost:5173', allowed)).toBe(false);
    expect(isOriginAllowed('http://localhost:5174', allowed)).toBe(false);
    expect(isOriginAllowed('http://localhost', allowed)).toBe(false);
    expect(isOriginAllowed('http://127.0.0.1:5173', allowed)).toBe(false);
    expect(isOriginAllowed('https://play.example.com.evil.test', allowed)).toBe(false);
    expect(isOriginAllowed('https://evil.test/https://play.example.com', allowed)).toBe(false);
  });

  it('refuses the opaque origin "null" (a sandboxed frame or a local file)', () => {
    expect(isOriginAllowed('null', allowed)).toBe(false);
  });

  it('compares the header exactly: a header is not normalised, so a near miss is a miss', () => {
    expect(isOriginAllowed('http://localhost:5173/', allowed)).toBe(false);
    expect(isOriginAllowed('HTTP://LOCALHOST:5173', allowed)).toBe(false);
    expect(isOriginAllowed('', allowed)).toBe(false);
  });

  it('refuses everything that names an origin when the list is empty, but still allows no header', () => {
    expect(isOriginAllowed('http://localhost:5173', [])).toBe(false);
    expect(isOriginAllowed(undefined, [])).toBe(true);
  });

  it('refuses names of Object.prototype', () => {
    expect(isOriginAllowed('constructor', allowed)).toBe(false);
    expect(isOriginAllowed('__proto__', allowed)).toBe(false);
  });
});

/**
 * Writes an origin the way a browser sends it in the `Origin` header, or returns `undefined` if the text
 * is not an origin that the server can allow.
 *
 * @remarks An origin here is a scheme (`http` or `https`), a host and an optional port, and nothing else.
 * A path other than a single trailing slash, a query, a fragment, user information, a wildcard, `null` and
 * every other scheme are refused, so the allow-list in the configuration cannot hold an entry that looks
 * like it protects something and matches nothing. The result is lower case, without the trailing slash and
 * without the default port of its scheme.
 *
 * @param value - Text such as `http://localhost:5173` or `https://Play.Example.com/`.
 * @returns The normalised origin, or `undefined` when `value` is not an origin.
 */
export function normalizeOrigin(value: string): string | undefined {
  // `URL` drops an empty query or fragment (`http://a.test?`), which would let a malformed entry through.
  if (/[?#]/.test(value)) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  if (url.username !== '' || url.password !== '') return undefined;
  if (url.pathname !== '/') return undefined;
  return url.origin;
}

/**
 * Decides whether a WebSocket upgrade may go ahead, from the `Origin` header of the request.
 *
 * @remarks The check protects against cross-site WebSocket hijacking: a page on another site can make a
 * browser open a connection to this server, and the browser always names that page in `Origin`. A request
 * with no `Origin` header does not come from a browser (a script, a test, a tool), which can send any
 * header it likes anyway, so it is allowed; refusing it would only break tools. The header is compared
 * exactly, not normalised: a browser writes it one way, and a near miss is a different origin.
 *
 * @param header - The value of the `Origin` header, or `undefined` if the request had none.
 * @param allowed - The allowed origins, as `normalizeOrigin` writes them.
 * @returns `true` if the upgrade is allowed.
 */
export function isOriginAllowed(header: string | undefined, allowed: readonly string[]): boolean {
  return header === undefined || allowed.includes(header);
}

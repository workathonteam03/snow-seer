/** Error with a classified `kind`: 'network' | 'timeout' | 'http' | 'parse' | 'aborted'. */
export class ApiError extends Error {
  constructor(kind, message, status) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    if (status !== undefined) this.status = status;
  }
}

export const isAborted = (err) => err instanceof ApiError && err.kind === 'aborted';

/**
 * fetch + JSON parse with a timeout and caller-abort support. Every failure becomes an ApiError.
 * `requireJson`: a present Content-Type without "json" fails as 'parse' (a missing header is tolerated).
 */
export async function fetchJson(
  url,
  { method = 'GET', headers, body, timeoutMs = 15000, signal, fetchImpl = globalThis.fetch, requireJson = false } = {},
) {
  if (signal?.aborted) throw new ApiError('aborted', 'Request aborted');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onCallerAbort = () => controller.abort();
  signal?.addEventListener('abort', onCallerAbort, { once: true });

  try {
    let response;
    try {
      response = await fetchImpl(url, { method, headers, body, signal: controller.signal });
    } catch (err) {
      if (signal?.aborted) throw new ApiError('aborted', 'Request aborted');
      if (timedOut) throw new ApiError('timeout', `Request timed out after ${timeoutMs} ms`);
      throw new ApiError('network', err?.message || 'Network error');
    }
    if (!response.ok) {
      throw new ApiError('http', `HTTP ${response.status}`, response.status);
    }
    if (requireJson) {
      const type = response.headers?.get?.('content-type');
      if (type && !type.toLowerCase().includes('json')) {
        throw new ApiError('parse', `Response is not JSON (${type})`);
      }
    }
    let text;
    try {
      text = await response.text();
    } catch {
      if (signal?.aborted) throw new ApiError('aborted', 'Request aborted');
      if (timedOut) throw new ApiError('timeout', `Request timed out after ${timeoutMs} ms`);
      throw new ApiError('network', 'Network error while reading the response');
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new ApiError('parse', 'Response is not valid JSON');
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}

/** Short user-facing text for an error. */
export function describeError(err) {
  if (err instanceof ApiError) {
    switch (err.kind) {
      case 'timeout':
        return 'timed out';
      case 'http':
        return `HTTP ${err.status}`;
      case 'network':
        return 'network error';
      case 'parse':
        return 'invalid response';
      case 'aborted':
        return 'cancelled';
      default:
        break;
    }
  }
  if (err?.name === 'OverpassParseError' || err?.name === 'WeatherParseError') return 'invalid response';
  return 'unexpected error';
}

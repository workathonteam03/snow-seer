import { describe, it, expect } from 'vitest';
import { fetchJson, ApiError, describeError } from '../src/api/http.js';

const jsonResponse = (body, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** A fetch that never resolves until its signal aborts. */
const hangingFetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });

describe('fetchJson', () => {
  it('returns parsed JSON on success', async () => {
    await expect(fetchJson('https://x.test', { fetchImpl: async () => jsonResponse({ ok: 1 }) })).resolves.toEqual({
      ok: 1,
    });
  });

  it('passes method, headers and body through', async () => {
    let seen;
    await fetchJson('https://x.test', {
      method: 'POST',
      headers: { A: 'b' },
      body: 'payload',
      fetchImpl: async (url, init) => {
        seen = { url, ...init };
        return jsonResponse({});
      },
    });
    expect(seen.method).toBe('POST');
    expect(seen.headers).toEqual({ A: 'b' });
    expect(seen.body).toBe('payload');
  });

  it('classifies a rejected fetch as network', async () => {
    const err = await fetchJson('https://x.test', {
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.kind).toBe('network');
  });

  it('classifies a 503 as http with status', async () => {
    const err = await fetchJson('https://x.test', { fetchImpl: async () => jsonResponse('busy', 503) }).catch((e) => e);
    expect(err.kind).toBe('http');
    expect(err.status).toBe(503);
  });

  it('classifies invalid JSON as parse', async () => {
    const err = await fetchJson('https://x.test', { fetchImpl: async () => jsonResponse('<html>') }).catch((e) => e);
    expect(err.kind).toBe('parse');
  });

  it('classifies a hanging fetch past timeoutMs as timeout', async () => {
    const err = await fetchJson('https://x.test', { timeoutMs: 10, fetchImpl: hangingFetch }).catch((e) => e);
    expect(err.kind).toBe('timeout');
  });

  it("classifies an abort of the caller's signal as aborted", async () => {
    const controller = new AbortController();
    const p = fetchJson('https://x.test', { signal: controller.signal, fetchImpl: hangingFetch });
    controller.abort();
    const err = await p.catch((e) => e);
    expect(err.kind).toBe('aborted');
  });

  it('rejects as aborted immediately when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    let called = false;
    const err = await fetchJson('https://x.test', {
      signal: controller.signal,
      fetchImpl: async () => {
        called = true;
        return jsonResponse({});
      },
    }).catch((e) => e);
    expect(err.kind).toBe('aborted');
    expect(called).toBe(false);
  });
});

describe('fetchJson requireJson', () => {
  const typed = (body, type) => async () => new Response(body, { status: 200, headers: { 'Content-Type': type } });

  it('rejects a text/html body as parse even when the text is valid JSON', async () => {
    const err = await fetchJson('https://x.test', {
      requireJson: true,
      fetchImpl: typed('{"elements":[]}', 'text/html; charset=utf-8'),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.kind).toBe('parse');
    expect(err.message).toBe('Response is not JSON (text/html; charset=utf-8)');
  });

  it('rejects application/xml', async () => {
    const err = await fetchJson('https://x.test', {
      requireJson: true,
      fetchImpl: typed('{}', 'application/xml'),
    }).catch((e) => e);
    expect(err.kind).toBe('parse');
  });

  it('accepts application/json; charset=utf-8', async () => {
    await expect(
      fetchJson('https://x.test', {
        requireJson: true,
        fetchImpl: typed('{"a":1}', 'application/json; charset=utf-8'),
      }),
    ).resolves.toEqual({ a: 1 });
  });

  it('tolerates a missing Content-Type header and lets JSON.parse decide', async () => {
    const fetchImpl = async () => ({ ok: true, status: 200, headers: new Headers(), text: async () => '{"a":2}' });
    await expect(fetchJson('https://x.test', { requireJson: true, fetchImpl })).resolves.toEqual({ a: 2 });
  });

  it('without requireJson a text/plain JSON body still parses', async () => {
    await expect(fetchJson('https://x.test', { fetchImpl: typed('{"a":3}', 'text/plain') })).resolves.toEqual({ a: 3 });
  });
});

describe('describeError', () => {
  it('gives short user texts', () => {
    expect(describeError(new ApiError('timeout', 'x'))).toBe('timed out');
    expect(describeError(new ApiError('http', 'x', 429))).toBe('HTTP 429');
    expect(describeError(new ApiError('network', 'x'))).toBe('network error');
    expect(describeError(new ApiError('parse', 'x'))).toBe('invalid response');
    expect(describeError(new Error('boom'))).toBe('unexpected error');
  });
});

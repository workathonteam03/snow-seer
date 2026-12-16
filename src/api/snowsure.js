import { SNOWSURE_URL } from '../config.js';
import { fetchJson, describeError } from './http.js';
import { buildMockExplanation, buildSnowSurePayload, extractAnswer } from '../lib/explain.js';

function mockAnswer(input, note) {
  let markdown;
  try {
    markdown = buildMockExplanation(input);
  } catch {
    markdown = '### ⚪ UNKNOWN\n\nNo explanation is available for this selection.';
  }
  return { source: 'mock', markdown, note };
}

/**
 * Ask SnowSure AI for an explanation. Never rejects (Invariant 7); without an API key
 * it makes no network call at all (Invariant 8). An aborted request also resolves to the
 * mock – the caller drops stale answers via its latest-guard ticket.
 */
export async function askSnowSure(input, opts) {
  const { apiKey, fetchImpl, signal, timeoutMs = 10000 } = opts ?? {};
  if (!apiKey) return mockAnswer(input, 'Local explanation engine – no SnowSure API key configured');
  try {
    const json = await fetchJson(SNOWSURE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(buildSnowSurePayload(input)),
      timeoutMs,
      signal,
      fetchImpl,
    });
    const answer = extractAnswer(json);
    if (answer) return { source: 'snowsure', markdown: answer, note: 'Answer from SnowSure AI' };
    return mockAnswer(input, 'SnowSure unavailable (no answer in response) – local explanation engine');
  } catch (err) {
    return mockAnswer(input, `SnowSure unavailable (${describeError(err)}) – local explanation engine`);
  }
}

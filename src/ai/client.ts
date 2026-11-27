// Browser client for the /api/explain proxy, with offline fallback.

import type { CpuSnapshot } from '../core/index';
import { buildPrompt, type GhostExtra, type GhostQuestion } from './buildPrompt';
import { offlineExplain } from './offline';

export interface AskParams {
  before: CpuSnapshot | null;
  after: CpuSnapshot;
  question?: GhostQuestion;
  extra?: GhostExtra;
}

export interface AskOptions {
  endpoint?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface GhostAnswer {
  text: string;
  source: 'ai' | 'offline';
  error?: string;
}

export const DEFAULT_ENDPOINT = '/api/explain';

export async function askGhost(params: AskParams, opts: AskOptions = {}): Promise<GhostAnswer> {
  const endpoint = opts.endpoint ?? DEFAULT_ENDPOINT;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const doFetch = opts.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const offline = (error: string, prefix = ''): GhostAnswer => ({
    text: prefix + offlineExplain(params.before, params.after, params.question, params.extra),
    source: 'offline',
    error,
  });

  if (typeof doFetch !== 'function') return offline('fetch unavailable');

  const prompt = buildPrompt(params.before, params.after, params.question, params.extra);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await doFetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(prompt),
      signal: ctrl.signal,
    });
    if (res.status === 429) {
      return offline('rate limited', 'The spirits are busy right now. Here is what I can tell you without them: ');
    }
    if (!res.ok) return offline(`HTTP ${res.status}`);
    const data = (await res.json()) as { text?: unknown };
    if (typeof data.text !== 'string' || data.text.trim() === '') return offline('empty answer');
    return { text: data.text.trim(), source: 'ai' };
  } catch (e) {
    const aborted = ctrl.signal.aborted;
    return offline(aborted ? 'timeout' : e instanceof Error ? e.message : 'network error');
  } finally {
    clearTimeout(timer);
  }
}

const availability = new Map<string, Promise<boolean>>();

/** Cheap GET check, cached per endpoint for the page session. Never throws. */
export function aiAvailable(endpoint: string = DEFAULT_ENDPOINT, fetchImpl?: typeof fetch): Promise<boolean> {
  const cached = availability.get(endpoint);
  if (cached) return cached;
  const doFetch = fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const p = (async (): Promise<boolean> => {
    if (typeof doFetch !== 'function') return false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await doFetch(endpoint, { method: 'GET', signal: ctrl.signal });
      if (!res.ok) return false;
      const data = (await res.json()) as { enabled?: unknown };
      return data.enabled === true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  })();
  availability.set(endpoint, p);
  return p;
}

/** Test helper: forget cached availability results. */
export function resetAiAvailableCache(): void {
  availability.clear();
}

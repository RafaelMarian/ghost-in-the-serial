import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiAvailable, askGhost, resetAiAvailableCache } from '../../src/ai/client';
import { cpuWith, stepN } from './helpers';

const { before, after } = stepN(cpuWith([0x74, 0xff, 0x24, 0x01]), 2);
const params = { before, after };

const ok = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('askGhost', () => {
  it('returns the AI text on success and posts system+user', async () => {
    const f = vi.fn(async () => ok({ text: ' Boo! A overflowed. ' }));
    const r = await askGhost(params, { fetchImpl: f as unknown as typeof fetch });
    expect(r).toEqual({ text: 'Boo! A overflowed.', source: 'ai' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/explain');
    const sent = JSON.parse(init.body as string);
    expect(typeof sent.system).toBe('string');
    expect(typeof sent.user).toBe('string');
  });

  it('falls back offline on timeout', async () => {
    const f = vi.fn(
      (_u: string, init: RequestInit) =>
        new Promise<Response>((_res, rej) => {
          init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
        }),
    );
    const r = await askGhost(params, { fetchImpl: f as unknown as typeof fetch, timeoutMs: 20 });
    expect(r.source).toBe('offline');
    expect(r.error).toBe('timeout');
    expect(r.text).toContain('ADD A,#01h');
  });

  it('falls back offline on 500', async () => {
    const r = await askGhost(params, { fetchImpl: (async () => ok({}, 500)) as unknown as typeof fetch });
    expect(r.source).toBe('offline');
    expect(r.error).toBe('HTTP 500');
    expect(r.text).toContain('ADD A,#01h');
  });

  it('adds a friendly note on 429', async () => {
    const r = await askGhost(params, { fetchImpl: (async () => ok({}, 429)) as unknown as typeof fetch });
    expect(r.source).toBe('offline');
    expect(r.text).toMatch(/^The spirits are busy/);
    expect(r.text).toContain('ADD A,#01h');
  });

  it('falls back offline on a network error', async () => {
    const r = await askGhost(params, {
      fetchImpl: (async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
    });
    expect(r.source).toBe('offline');
    expect(r.error).toBe('Failed to fetch');
  });

  it('falls back offline on a malformed answer', async () => {
    const r = await askGhost(params, { fetchImpl: (async () => ok({ nope: 1 })) as unknown as typeof fetch });
    expect(r.source).toBe('offline');
  });
});

describe('aiAvailable', () => {
  beforeEach(() => resetAiAvailableCache());

  it('reads enabled and caches the result', async () => {
    const f = vi.fn(async () => ok({ enabled: true }));
    const impl = f as unknown as typeof fetch;
    expect(await aiAvailable('/api/explain', impl)).toBe(true);
    expect(await aiAvailable('/api/explain', impl)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('is false when disabled, non-200 or failing', async () => {
    expect(await aiAvailable('/a', (async () => ok({ enabled: false })) as unknown as typeof fetch)).toBe(false);
    expect(await aiAvailable('/b', (async () => ok({}, 404)) as unknown as typeof fetch)).toBe(false);
    expect(
      await aiAvailable('/c', (async () => {
        throw new Error('x');
      }) as unknown as typeof fetch),
    ).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { createHandler, type Env } from '../../netlify/functions/explain.mjs';

const BEDROCK: Env = {
  BEDROCK_MODEL_ID: 'anthropic.claude-3-haiku-20240307-v1:0',
  AWS_BEARER_TOKEN_BEDROCK: 'secret-token',
  BEDROCK_REGION: 'us-west-2',
};
const OPENAI: Env = {
  AI_PROVIDER: 'openai',
  OPENAI_API_KEY: 'sk-secret',
  OPENAI_MODEL: 'gpt-4o-mini',
  OPENAI_BASE_URL: 'https://example.test/v1/',
};

const URL_ = 'https://ghost.example/api/explain';
const post = (body: unknown, headers: Record<string, string> = {}): Request =>
  new Request(URL_, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const good = { system: 'sys', user: '{"a":1}' };
const jres = (b: unknown, status = 200): Response => new Response(JSON.stringify(b), { status });

describe('explain function', () => {
  it('GET reports enabled flag', async () => {
    const on = createHandler({ env: () => BEDROCK });
    const off = createHandler({ env: () => ({}) });
    expect(await (await on(new Request(URL_))).json()).toEqual({ enabled: true });
    expect(await (await off(new Request(URL_))).json()).toEqual({ enabled: false });
  });

  it('POST bedrock happy path uses Converse with bearer auth', async () => {
    const f = vi.fn(async () => jres({ output: { message: { content: [{ text: ' Hello ghost ' }] } } }));
    const h = createHandler({ env: () => BEDROCK, fetchImpl: f as unknown as typeof fetch });
    const res = await h(post(good));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: 'Hello ghost' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://bedrock-runtime.us-west-2.amazonaws.com/model/anthropic.claude-3-haiku-20240307-v1%3A0/converse',
    );
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-token');
    const sent = JSON.parse(init.body as string);
    expect(sent.system).toEqual([{ text: 'sys' }]);
    expect(sent.messages).toEqual([{ role: 'user', content: [{ text: '{"a":1}' }] }]);
    expect(sent.inferenceConfig).toEqual({ maxTokens: 300, temperature: 0.3 });
  });

  it('POST openai happy path', async () => {
    const f = vi.fn(async () => jres({ choices: [{ message: { content: 'Boo' } }] }));
    const h = createHandler({ env: () => OPENAI, fetchImpl: f as unknown as typeof fetch });
    const res = await h(post(good));
    expect(await res.json()).toEqual({ text: 'Boo' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.test/v1/chat/completions');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-secret');
    expect(JSON.parse(init.body as string).model).toBe('gpt-4o-mini');
  });

  it('rate limits the 11th request per IP', async () => {
    const f = vi.fn(async () => jres({ output: { message: { content: [{ text: 'ok' }] } } }));
    const h = createHandler({ env: () => BEDROCK, fetchImpl: f as unknown as typeof fetch, now: () => 1000 });
    const hdr = { 'x-nf-client-connection-ip': '1.2.3.4' };
    for (let i = 0; i < 10; i++) expect((await h(post(good, hdr))).status).toBe(200);
    expect((await h(post(good, hdr))).status).toBe(429);
    expect((await h(post(good, { 'x-nf-client-connection-ip': '5.6.7.8' }))).status).toBe(200);
  });

  it('window slides after a minute', async () => {
    let t = 0;
    const f = vi.fn(async () => jres({ output: { message: { content: [{ text: 'ok' }] } } }));
    const h = createHandler({ env: () => BEDROCK, fetchImpl: f as unknown as typeof fetch, now: () => t });
    for (let i = 0; i < 10; i++) await h(post(good));
    expect((await h(post(good))).status).toBe(429);
    t = 61_000;
    expect((await h(post(good))).status).toBe(200);
  });

  it('rejects oversized bodies with 413', async () => {
    const h = createHandler({ env: () => BEDROCK });
    const res = await h(post({ system: 'x', user: 'y'.repeat(17 * 1024) }));
    expect(res.status).toBe(413);
  });

  it('rejects bad JSON and wrong shapes with 400', async () => {
    const h = createHandler({ env: () => BEDROCK });
    expect((await h(post('{nope'))).status).toBe(400);
    expect((await h(post({ system: 1, user: 'x' }))).status).toBe(400);
    expect((await h(post({ system: 'x' }))).status).toBe(400);
  });

  it('returns 503 with enabled false when env is missing', async () => {
    const h = createHandler({ env: () => ({}) });
    const res = await h(post(good));
    expect(res.status).toBe(503);
    expect((await res.json()).enabled).toBe(false);
  });

  it('maps upstream failures and refuses cross-origin callers', async () => {
    const bad = createHandler({ env: () => BEDROCK, fetchImpl: (async () => jres({}, 500)) as unknown as typeof fetch });
    expect((await bad(post(good))).status).toBe(502);
    const busy = createHandler({ env: () => BEDROCK, fetchImpl: (async () => jres({}, 429)) as unknown as typeof fetch });
    expect((await busy(post(good))).status).toBe(429);
    const h = createHandler({ env: () => BEDROCK });
    const res = await h(post(good, { origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('never echoes the key or prompt in error bodies', async () => {
    const h = createHandler({
      env: () => BEDROCK,
      fetchImpl: (async () => {
        throw new Error('boom secret-token');
      }) as unknown as typeof fetch,
    });
    const res = await h(post(good));
    const text = await res.text();
    expect(res.status).toBe(502);
    expect(text).not.toContain('secret-token');
  });
});

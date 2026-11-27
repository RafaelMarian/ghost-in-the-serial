// Serverless proxy for the Ghost helper. Holds the model key; the browser never sees it.
// Standalone on purpose: no imports from src/.

export type Env = Record<string, string | undefined>;

export interface HandlerDeps {
  env?: () => Env;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export const MAX_BODY_BYTES = 16 * 1024;
export const RATE_LIMIT = 10;
export const RATE_WINDOW_MS = 60_000;
const UPSTREAM_TIMEOUT_MS = 9_000;
const MAX_ANSWER_CHARS = 1_200;

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

type Provider =
  | { kind: 'bedrock'; region: string; modelId: string; token: string }
  | { kind: 'openai'; baseUrl: string; model: string; key: string };

/** Returns null when the needed env vars are missing. */
export function resolveProvider(env: Env): Provider | null {
  const kind = (env.AI_PROVIDER ?? 'bedrock').toLowerCase();
  if (kind === 'openai') {
    const key = env.OPENAI_API_KEY;
    const model = env.OPENAI_MODEL;
    if (!key || !model) return null;
    const baseUrl = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    return { kind: 'openai', baseUrl, model, key };
  }
  const token = env.AWS_BEARER_TOKEN_BEDROCK || env.BEDROCK_API_KEY;
  const modelId = env.BEDROCK_MODEL_ID;
  if (!token || !modelId) return null;
  const region = env.BEDROCK_REGION || env.AWS_REGION || 'us-east-1';
  return { kind: 'bedrock', region, modelId, token };
}

async function callModel(
  p: Provider,
  system: string,
  user: string,
  doFetch: typeof fetch,
): Promise<{ status: number; text?: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    if (p.kind === 'bedrock') {
      const url = `https://bedrock-runtime.${p.region}.amazonaws.com/model/${encodeURIComponent(p.modelId)}/converse`;
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p.token}` },
        body: JSON.stringify({
          system: [{ text: system }],
          messages: [{ role: 'user', content: [{ text: user }] }],
          inferenceConfig: { maxTokens: 300, temperature: 0.3 },
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) return { status: res.status };
      const data = (await res.json()) as {
        output?: { message?: { content?: Array<{ text?: unknown }> } };
      };
      const t = data.output?.message?.content?.find((c) => typeof c.text === 'string')?.text;
      return { status: 200, text: typeof t === 'string' ? t : undefined };
    }
    const res = await doFetch(`${p.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
      body: JSON.stringify({
        model: p.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: 300,
        temperature: 0.3,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) return { status: res.status };
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    const t = data.choices?.[0]?.message?.content;
    return { status: 200, text: typeof t === 'string' ? t : undefined };
  } finally {
    clearTimeout(timer);
  }
}

function clientIp(req: Request, context: unknown): string {
  const ctxIp = (context as { ip?: unknown } | null | undefined)?.ip;
  if (typeof ctxIp === 'string' && ctxIp) return ctxIp;
  const h = req.headers;
  return (
    h.get('x-nf-client-connection-ip') ||
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

/**
 * Build a request handler. Rate limiting is an in-memory sliding window per client IP, so it is
 * best-effort: each warm function instance keeps its own counters and they reset on cold start.
 */
export function createHandler(deps: HandlerDeps = {}): (req: Request, context?: unknown) => Promise<Response> {
  const getEnv = deps.env ?? ((): Env => process.env);
  const now = deps.now ?? (() => Date.now());
  const hits = new Map<string, number[]>();

  const limited = (ip: string): boolean => {
    const t = now();
    const recent = (hits.get(ip) ?? []).filter((x) => t - x < RATE_WINDOW_MS);
    if (recent.length >= RATE_LIMIT) {
      hits.set(ip, recent);
      return true;
    }
    recent.push(t);
    hits.set(ip, recent);
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.every((x) => t - x >= RATE_WINDOW_MS)) hits.delete(k);
    }
    return false;
  };

  return async (req: Request, context?: unknown): Promise<Response> => {
    const provider = resolveProvider(getEnv());

    // Same-origin only: no CORS headers are ever sent, and cross-origin callers are refused.
    const origin = req.headers.get('origin');
    if (origin !== null && origin !== new URL(req.url).origin) {
      return json(403, { error: 'forbidden' });
    }

    if (req.method === 'GET') return json(200, { enabled: provider !== null });
    if (req.method !== 'POST') return json(405, { error: 'method not allowed' }, { allow: 'GET, POST' });
    if (provider === null) return json(503, { error: 'AI is not configured', enabled: false });

    if (limited(clientIp(req, context))) {
      return json(429, { error: 'too many requests' }, { 'retry-after': '60' });
    }

    const declared = Number(req.headers.get('content-length') ?? '0');
    if (declared > MAX_BODY_BYTES) return json(413, { error: 'body too large' });
    let raw: string;
    try {
      raw = await req.text();
    } catch {
      return json(400, { error: 'unreadable body' });
    }
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json(413, { error: 'body too large' });

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(400, { error: 'invalid JSON' });
    }
    const b = body as { system?: unknown; user?: unknown } | null;
    if (
      typeof b !== 'object' || b === null ||
      typeof b.system !== 'string' || typeof b.user !== 'string' ||
      b.system.trim() === '' || b.user.trim() === ''
    ) {
      return json(400, { error: 'expected { system: string, user: string }' });
    }

    try {
      const r = await callModel(provider, b.system, b.user, deps.fetchImpl ?? fetch);
      if (r.status === 429) return json(429, { error: 'model is busy' }, { 'retry-after': '30' });
      if (r.status !== 200 || !r.text || r.text.trim() === '') return json(502, { error: 'upstream error' });
      return json(200, { text: r.text.trim().slice(0, MAX_ANSWER_CHARS) });
    } catch {
      // Never log the key or prompt; only that the call failed.
      return json(502, { error: 'upstream unavailable' });
    }
  };
}

const handler = createHandler();

export default async (req: Request, context: unknown): Promise<Response> => handler(req, context);

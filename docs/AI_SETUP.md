# Enabling the AI Ghost

The "Ask the Ghost" button works without any setup: it falls back to an offline, rule-based explanation. To get model-written answers, deploy to Netlify and set a few environment variables. The key stays in the serverless function (`netlify/functions/explain.mts`) and never reaches the browser.

## Netlify setup

`netlify.toml` already sets the build (`npm run build`, publish `dist`) and redirects `/api/explain` to `/.netlify/functions/explain`.

In Netlify: Site configuration, Environment variables. Set variables for one provider.

### Option A: Amazon Bedrock (default)

| Variable | Required | Example |
|---|---|---|
| `AWS_BEARER_TOKEN_BEDROCK` | yes | a Bedrock API key (long-term or short-term). `BEDROCK_API_KEY` is accepted as an alias. |
| `BEDROCK_MODEL_ID` | yes | a model or inference profile ID you have access to, e.g. `anthropic.claude-3-haiku-20240307-v1:0` or `us.amazon.nova-lite-v1:0` |
| `BEDROCK_REGION` | no | `us-east-1` (default). `AWS_REGION` is used if `BEDROCK_REGION` is unset. |

Steps:
1. In the AWS console, Amazon Bedrock, Model access: enable the model in your region.
2. Create an API key (Bedrock console, API keys). A long-term key is simplest; short-term keys expire within 12 hours. AWS recommends short-term keys for production.
3. Add the variables above in Netlify and redeploy.

The function calls `POST https://bedrock-runtime.{region}.amazonaws.com/model/{modelId}/converse` with `Authorization: Bearer <key>`, a `system` array, one user message, and `inferenceConfig` (`maxTokens` 300, `temperature` 0.3). It reads `output.message.content[0].text`.

Netlify may refuse some variable names that start with `AWS_` because they collide with reserved Lambda names. If so, use `BEDROCK_API_KEY` and `BEDROCK_REGION`.

### Option B: OpenAI-compatible

| Variable | Required | Example |
|---|---|---|
| `AI_PROVIDER` | yes | `openai` |
| `OPENAI_API_KEY` | yes | your key |
| `OPENAI_MODEL` | yes | `gpt-4o-mini` |
| `OPENAI_BASE_URL` | no | `https://api.openai.com/v1` (default). Any compatible server works. |

## Behaviour and limits

- `GET /api/explain` returns `{ "enabled": true|false }`. The UI uses it to decide whether to show the AI badge.
- `POST /api/explain` takes `{ system, user }` (strings, body max 16 KB) and returns `{ text }`.
- Rate limit: 10 requests per minute per IP, answered with 429. The counter is in memory, so it is best-effort: each warm function instance counts separately and resets on cold start. For a hard limit, use a Netlify rate-limiting rule or a shared store.
- Same-origin only. The function sends no CORS headers and returns 403 when an `Origin` header does not match the site.
- The function never logs the key or the prompt.
- Any failure (429, 5xx, timeout after 10 s, network) makes the browser show the offline answer instead.

## Cost

Each click sends about 1 to 3 KB of prompt and asks for at most 300 output tokens, so a small model costs a fraction of a cent per click. Set a monthly budget alert in AWS Billing, and keep the rate limit on.

## Testing locally

Unit tests (no network, no key): `npx vitest run tests/ai`.

Against the real function:

```powershell
npm i -g netlify-cli
$env:BEDROCK_MODEL_ID = "anthropic.claude-3-haiku-20240307-v1:0"
$env:AWS_BEARER_TOKEN_BEDROCK = "<your key>"
netlify dev
```

`netlify dev` serves the site and the function together, so `/api/explain` works from the page. Quick check:

```powershell
Invoke-RestMethod http://localhost:8888/api/explain
```

Without the variables, the page still works and shows the offline ghost.

## Sources checked

- Using a Bedrock API key (bearer header): https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys-use.html
- API keys overview (short-term vs long-term): https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys.html
- Converse API request and response shape: https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html

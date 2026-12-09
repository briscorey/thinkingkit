// Cloudflare Pages Function: POST /api/advisor
// Keeps the Anthropic API key on the server. Set ANTHROPIC_API_KEY as an
// encrypted environment variable in the Cloudflare Pages project settings.
// Without the key it answers 503 and the page falls back to the instant matcher.

const MODEL = 'claude-haiku-5-5';
const MAX_INPUT = 1500;

let catalogCache = null;

async function getCatalog(env, request) {
  if (catalogCache) return catalogCache;
  const url = new URL('/js/models-data.js', request.url);
  const res = env.ASSETS ? await env.ASSETS.fetch(url) : await fetch(url);
  const src = await res.text();
  const json = src.slice(src.indexOf('['), src.lastIndexOf(']') + 1);
  const models = JSON.parse(json);
  catalogCache = models.map(m => `${m.t} — ${m.o} (${(m.u || []).join(', ')})`).join('\n');
  return catalogCache;
}

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return reply(503, { error: 'not_configured' });

  // Only accept calls from this site's own pages.
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return reply(403, { error: 'forbidden' });
  }

  let situation = '';
  try {
    situation = String((await request.json()).situation || '').trim();
  } catch (e) {
    return reply(400, { error: 'bad_request' });
  }
  if (situation.length < 10) return reply(400, { error: 'too_short' });
  situation = situation.slice(0, MAX_INPUT);

  const catalog = await getCatalog(env, request);
  const prompt = `You are the mental models advisor for ThinkingKit.org. A visitor has described their situation. Recommend the 3 to 5 models from the catalogue that fit best, most relevant first.

For each one write: **Exact Model Name** — then 2 or 3 sentences on how it applies to their specific situation, referring to details they gave. Use only model names from the catalogue, spelled exactly. No preamble.

CATALOGUE:
${catalog}

VISITOR'S SITUATION:
${situation}`;

  const api = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 800, messages: [{ role: 'user', content: prompt }] }),
  });

  if (!api.ok) return reply(502, { error: 'upstream', status: api.status });
  const data = await api.json();
  const text = (data.content || []).map(c => c.text || '').join('');
  return reply(200, { text });
}

export async function onRequest() {
  return reply(405, { error: 'method_not_allowed' });
}

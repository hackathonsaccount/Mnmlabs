/* MNM free AI connection for Cloudflare Pages (advanced mode).
   Needs a Workers AI binding with the variable name AI. No API key is stored anywhere.
   Only /api/* reaches this file (see _routes.json); the rest of the site is served as static files. */
const MODEL = '@cf/zai-org/glm-4.7-flash';
const SYSTEM = 'You are the science assistant inside MNM, an educational mathematics, neuroscience and medicine website. Answer clearly and concisely in plain text, without Markdown. Separate well-established evidence from simplifications or model assumptions, and say when something is uncertain or debated. Never invent citations or numbers. The site’s simulations are simplified teaching models. Do not give personal diagnosis or treatment advice; suggest a clinician for personal health questions. If asked for a harder question, pose one and wait for the answer before revealing it.';
const MAX_BODY = 40000, MAX_TURNS = 9, MAX_CHARS = 6000, MAX_TOKENS = 900;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function cleanMessages(input) {
  if (!Array.isArray(input) || !input.length || input.length > MAX_TURNS) return null;
  const out = [];
  for (const m of input) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) return null;
    out.push({ role: m.role, content: m.content.slice(0, MAX_CHARS) });
  }
  return out[out.length - 1].role === 'user' ? out : null;
}

async function chat(request, env, url) {
  if (request.method === 'GET') return json({ ai: !!env.AI });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  // Browsers send Origin on POST: this stops other websites from using your allowance.
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Forbidden' }, 403);
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return json({ error: 'Send JSON' }, 415);
  if (!env.AI) return json({ error: 'AI binding missing' }, 503);
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'Message too long' }, 413);
  let body; try { body = JSON.parse(text); } catch { return json({ error: 'Invalid JSON' }, 400); }
  const messages = cleanMessages(body?.messages);
  if (!messages) return json({ error: 'Invalid messages' }, 400);
  try {
    const stream = await env.AI.run(env.AI_MODEL || MODEL, {
      messages: [{ role: 'system', content: SYSTEM }, ...messages],
      stream: true, max_tokens: MAX_TOKENS, chat_template_kwargs: { enable_thinking: false },
    });
    return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  } catch (e) {
    const why = String(e?.message || e);
    console.error('Workers AI error:', why);
    if (/neuron|allocation|rate.?limit|capacity|\b(429|3036|3040|4006)\b/i.test(why)) return json({ error: 'limit' }, 429);
    return json({ error: 'The AI service returned an error' }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/chat') return chat(request, env, url);
    return env.ASSETS.fetch(request);
  },
};

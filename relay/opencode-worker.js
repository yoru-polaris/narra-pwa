// OpenCode Go 用の中継（Cloudflare Workers に貼って使う）。アプリ本体では読み込まない。
//
// OpenCode の API はブラウザから直接呼べない（CORS）ので、この中継を通す。
//   アプリ → この中継 → https://opencode.ai
// - 受け付けるのは、自分のアプリ（ALLOWED_ORIGIN）からの呼び出しだけ
// - 転送先は opencode.ai の /zen/… と /inference/… だけ（他人が勝手に使える中継にしない）
// - API キーはここに保存しない。アプリから届いたもの（Authorization か x-goog-api-key）をそのまま渡すだけ
// - 返事は少しずつ届く形（ストリーム）のまま流す

const ALLOWED_ORIGIN = 'https://yoru-polaris.github.io';
const TARGET = 'https://opencode.ai';

export default {
  async fetch(req) {
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-goog-api-key, x-opencode-session',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    if (req.headers.get('Origin') !== ALLOWED_ORIGIN) return new Response('forbidden', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(req.url);
    if (!/^\/(zen|inference)\//.test(url.pathname)) return new Response('not found', { status: 404, headers: cors });

    // 送られてきた分だけを転送する（認証：OpenAI 互換は Authorization、Google 形式は x-goog-api-key。
    // x-opencode-session は OpenCode Go が求める会話ごとのID）
    const headers = { 'Content-Type': req.headers.get('Content-Type') || 'application/json' };
    for (const name of ['Authorization', 'x-goog-api-key', 'x-opencode-session']) {
      const v = req.headers.get(name);
      if (v) headers[name] = v;
    }
    const upstream = await fetch(TARGET + url.pathname + url.search, {
      method: req.method,
      headers,
      body: req.method === 'POST' ? req.body : undefined,
    });
    const out = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(cors)) out.set(k, v);
    return new Response(upstream.body, { status: upstream.status, headers: out });
  },
};

// 遅延ティア用の中継（Cloudflare Workers に貼って使う）。アプリ本体では読み込まない。
//
// 遅延ティア（Vertex AI の Interactions API・service_tier: "deferred"）は API キーを受け付けず、
// Google の通行証（OAuth のアクセストークン）が要る。この中継が、サービスアカウントの鍵から通行証を作って代わりに送る。
//   アプリ → この中継 → https://aiplatform.googleapis.com/v1/projects/…/locations/global/interactions
//
// 守り：
// - 受け付けるのは、自分のアプリ（ALLOWED_ORIGIN）から、合言葉（x-relay-token）付きで来たものだけ
// - 通すのは「遅延ティアの依頼を作る・様子を見る・取り消す」の3つだけ。作るときは必ず遅延ティアにする
//   （通常の料金の呼び出しや、ほかの Google Cloud の操作には使えない）
// - 鍵と合言葉は、Cloudflare の「シークレット」に入れる（このファイルには書かない）
//     SA_KEY       … サービスアカウントの鍵（JSON をまるごと）。権限は「Vertex AI ユーザー」だけにする
//     RELAY_TOKEN  … 合言葉（長いランダムな文字列）。アプリの接続先にも同じものを入れる
//
// やめるとき：Google Cloud で鍵を削除 → サービスアカウントを削除 → この Worker を削除。

const ALLOWED_ORIGIN = 'https://yoru-polaris.github.io';
const GOOGLE = 'https://aiplatform.googleapis.com/v1';
const CREATE_FIELDS = ['model', 'input', 'system_instruction', 'generation_config'];   // 作るときに通す項目（ほかは捨てる）

const enc = new TextEncoder();
const b64url = (data) => {
  const bytes = typeof data === 'string' ? enc.encode(data) : new Uint8Array(data);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// 文字列を同じ時間で比べる（合言葉の総当たりで、どこまで合っているかを悟られないように）
function sameText(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

// サービスアカウントの鍵から通行証（1時間有効）を作る。切れる少し前までは使い回す
let cached = null;
async function accessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 120 > now) return cached.token;
  const key = JSON.parse(env.SA_KEY);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const der = Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, enc.encode(`${head}.${claim}`));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${b64url(sig)}` }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) throw new Error(`通行証を作れませんでした（${r.status}）：${data.error_description || data.error || '不明'}`);
  cached = { token: data.access_token, exp: now + (data.expires_in || 3600) };
  return cached.token;
}

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-relay-token',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.headers.get('Origin') !== ALLOWED_ORIGIN) return new Response('forbidden', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!env.SA_KEY || !env.RELAY_TOKEN) return reply(500, { error: { message: '中継の設定が足りません（SA_KEY と RELAY_TOKEN をシークレットに入れてください）' } });
    let given = '';
    try { given = decodeURIComponent(req.headers.get('x-relay-token') || ''); } catch { /* 読めない合言葉は違うものとして扱う */ }
    if (!sameText(given, env.RELAY_TOKEN)) return reply(401, { error: { message: '合言葉が違います' } });

    const url = new URL(req.url);
    const m = /^\/interactions(?:\/([\w-]+)(\/cancel)?)?$/.exec(url.pathname);
    if (!m) return reply(404, { error: { message: 'not found' } });
    const [, id, cancel] = m;
    let project;
    try { project = JSON.parse(env.SA_KEY).project_id; } catch { return reply(500, { error: { message: 'SA_KEY が JSON として読めません' } }); }
    const base = `${GOOGLE}/projects/${encodeURIComponent(project)}/locations/global/interactions`;

    let target;
    let init;
    if (!id && req.method === 'POST') {
      // 作る：決まった項目だけを通し、必ず遅延ティア・裏で処理・保存あり・ストリームなし にする
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') return reply(400, { error: { message: '送られた内容が読めません' } });
      const out = {};
      for (const k of CREATE_FIELDS) if (body[k] !== undefined) out[k] = body[k];
      Object.assign(out, { service_tier: 'deferred', background: true, store: true });
      target = base;
      init = { method: 'POST', body: JSON.stringify(out) };
    } else if (id && !cancel && req.method === 'GET') {
      target = `${base}/${id}`;   // 様子を見る（ストリームは通さない）
      init = { method: 'GET' };
    } else if (id && cancel && req.method === 'POST') {
      target = `${base}/${id}/cancel`;
      init = { method: 'POST', body: '' };
    } else {
      return reply(405, { error: { message: 'この操作は通せません' } });
    }

    let token;
    try { token = await accessToken(env); } catch (e) { return reply(502, { error: { message: e.message } }); }
    const upstream = await fetch(target, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    const text = await upstream.text();
    return new Response(text, { status: upstream.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};

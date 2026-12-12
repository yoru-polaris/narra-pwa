// 各APIへの接続。streamChat は { text } / { thought } / { notice } を順に返す。

export const CONN_TYPES = {
  vertex: 'Vertex AI（APIキー）',
  gemini: 'Gemini（Google AI Studio）',
  openai: 'OpenAI互換（OpenRouterなど）',
  dummy: 'ダミーAI（動作確認用・通信しません）',
};

export const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? undefined : Number(v));

async function* sse(resp) {
  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const parse = (line) => {
    if (!line.startsWith('data:')) return;
    const d = line.slice(5).trim();
    if (!d || d === '[DONE]') return;
    try { return JSON.parse(d); } catch { /* 途中で切れた行は無視 */ }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const obj = parse(buf.slice(0, i).replace(/\r$/, ''));
      buf = buf.slice(i + 1);
      if (obj) yield obj;
    }
  }
  const last = parse(buf.trim());
  if (last) yield last;
}

const HINTS = {
  400: 'リクエストの内容が受け付けられませんでした。温度や思考の設定がこのモデルに合っていない可能性があります。温度を空欄に、思考の設定を「指定しない」にして試してください。',
  401: 'APIキーが正しくないか、この接続先では使えないキーです。',
  403: 'このキーには権限がありません。APIが有効になっているか確認してください。',
  404: 'モデル名が見つかりません。モデル名のつづりを確認してください。',
  429: 'Google側が混み合っています（あなたの利用上限とは限りません。モデルを共有している全員で取り合っている状態です）。少し待ってやり直すか、別のモデルを使ってください。Vertex なら、接続先のリージョンを「global」にすると起きにくくなります。',
};

async function fail(resp) {
  let detail = await resp.text();
  try {
    let j = JSON.parse(detail);
    if (Array.isArray(j)) j = j[0];
    detail = j?.error?.message || detail;
  } catch { /* JSONでなければそのまま */ }
  let hint = HINTS[resp.status] || (resp.status >= 500 ? 'サーバー側のエラーです。少し待ってやり直してください。' : '');
  // 「このリージョンにそのモデルが無い」エラー：プロジェクト番号を拾い、global を案内する
  const where = /projects\/([\w-]+)\/locations\/([\w-]+)\/publishers\/google\/models\/([\w.-]+)/.exec(detail);
  if (resp.status === 404 && where) {
    hint = `モデル「${where[3]}」は、今のリージョン（${where[2]}）では使えないようです。\n歯車 →「接続先」の「リージョン」を「global」にしてみてください。プロジェクト番号（${where[1]}）は自動で入れました。`;
  }
  const err = new Error(`エラー ${resp.status}\n${hint}\n\n（サーバーからの返事）\n${detail}`.trim());
  err.status = resp.status;
  if (where) err.vertexProject = where[1];
  err.retryable = resp.status === 429 || resp.status >= 500;
  throw err;
}

// ---------- 通信の記録 ----------
// AIに送ったリクエストを、直近 LOG_MAX 件だけこの端末に残す（中身の文章やキーは残さない）。
const LOG_MAX = 80;
const LOG_KEY = 'sousaku:netlog';
export function readNetLog() {
  try { return JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch { return []; }
}
export function clearNetLog() { try { localStorage.removeItem(LOG_KEY); } catch { /* 何もしない */ } }
function logNet(entry) {
  try {
    const list = readNetLog();
    list.push(entry);
    localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(-LOG_MAX)));
  } catch { /* 保存できなくても通信は続ける */ }
}

// meta: { purpose, conn } … 通信の記録に残す用途と接続先の名前（送信ごとに渡す。同時に送っても取り違えない）
async function post(url, headers, body, signal, meta = {}) {
  let resp;
  const text = JSON.stringify(body);
  const u = new URL(url);
  const entry = {
    at: Date.now(), purpose: meta.purpose || '返事', conn: meta.conn || '',
    project: /projects\/([\w.-]+)\//.exec(u.pathname)?.[1] || '',
    masked: maskPairs.length,
    host: u.host.replace('generativelanguage.googleapis.com', 'AI Studio').replace(/aiplatform(\.\w+\.rep)?\.googleapis\.com|[\w-]+-aiplatform\.googleapis\.com/, (h) => `Vertex ${/locations\/([\w-]+)/.exec(u.pathname)?.[1] || '（既定）'}`),
    model: body.model || /models\/([\w.-]+):/.exec(u.pathname)?.[1] || '',
    kb: Math.round(text.length / 1024),
  };
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: text,
      signal,
    });
    entry.status = resp.status;
    entry.ms = Date.now() - entry.at;
    logNet(entry);
  } catch (e) {
    entry.status = e.name === 'AbortError' ? '中止' : '通信失敗';
    entry.ms = Date.now() - entry.at;
    logNet(entry);
    if (e.name === 'AbortError') throw e;
    const err = new Error(`通信できませんでした。電波の状態やURLを確認してください。\n（${e.message}）`);
    err.retryable = true;
    throw err;
  }
  if (!resp.ok) await fail(resp);
  return resp;
}

const BLOCK_REASONS = {
  SAFETY: '安全フィルターにより止められました',
  PROHIBITED_CONTENT: '禁止コンテンツと判定され止められました',
  RECITATION: '既存の文章との重複と判定され止められました',
  MAX_TOKENS: '最大出力トークンに達して途中で終わりました',
  BLOCKLIST: '禁止語句により止められました',
  OTHER: '不明な理由で止められました',
};

// APIキーの目印（キーそのものではない短い番号）。プロジェクトが「どのキーで分かったものか」を覚えておくのに使う。
export function keyTag(key) {
  let h = 2166136261;
  for (const ch of String(key || '').trim()) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

// 今のキーで使ってよいプロジェクト。別のキーのときに覚えたものは使わない（別アカウントへ送ってしまうため）。
export function projectFor(conn) {
  const p = (conn.project || '').trim();
  return p && conn.projectFor === keyTag(conn.apiKey) ? p : '';
}

// 遅延ティア（Interactions API・service_tier: "deferred"）が、この API キーで使えるかの確認。
// ごく短い依頼を1つ送り、受け付けられたら、順番待ちのうちにすぐ取り消す（順番待ちのうちに取り消した分は料金がかからない）。
// 遅延ティアは global の送り先だけ。プロジェクトが分かっていないと送れない。
export async function probeDeferred(conn) {
  const project = projectFor(conn);
  if (!project) throw new Error('まだプロジェクトが分かっていません。先に普通の「接続テスト」をして、プロジェクトを覚えさせてください（リージョンを global にしておくと確実です）。');
  const base = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/global/interactions`;
  const headers = { 'x-goog-api-key': conn.apiKey.trim() };
  const resp = await post(base, headers, { model: conn.model.trim(), input: 'OKとだけ返してください。', service_tier: 'deferred', background: true, store: true }, undefined, { purpose: '遅延ティアの確認', conn: conn.name });
  const data = await resp.json().catch(() => ({}));
  let cancelled = '';
  if (data.id && ['queued', 'in_progress'].includes(data.status)) {
    try {
      const r = await post(`${base}/${encodeURIComponent(data.id)}/cancel`, headers, {}, undefined, { purpose: '遅延ティアの取り消し', conn: conn.name });
      cancelled = (await r.json().catch(() => ({}))).status || 'cancelled';
    } catch (e) {
      cancelled = `取り消せませんでした：${e.message}`;
    }
  }
  return { status: data.status || '', tier: data.service_tier || '', id: data.id || '', cancelled };
}

// ---------- 遅延ティア（中継を通す） ----------
// 遅延ティアは API キーを受け付けないので、通行証を作れる中継（relay/deferred-worker.js）に送る。
// 送ると「順番待ち」の番号が返り、あとで様子を見に行って、できていたら受け取る。
// 伏せ字は、送るときに置き換え、受け取った返事を元に戻す（streamChat と同じ）。
const relayBase = (conn) => (conn.deferredUrl || '').trim().replace(/\/+$/, '');
async function relay(conn, path, method, body, purpose) {
  const base = relayBase(conn);
  if (!base) throw new Error('遅延ティア用の中継のURLが入っていません。接続先の「遅延で送る」の欄に入れてください。');
  // 通信の見出しには英数字しか入らないので、日本語の合言葉でも送れるよう符号化する（中継で元に戻す）
  const headers = { 'x-relay-token': encodeURIComponent((conn.deferredToken || '').trim()) };
  if (method === 'POST') return (await post(`${base}${path}`, headers, body || {}, undefined, { purpose, conn: conn.name })).json();
  const entry = { at: Date.now(), purpose, conn: conn.name, host: '遅延の中継', model: conn.model, kb: 0, masked: 0, project: '' };
  let resp;
  try {
    resp = await fetch(`${base}${path}`, { headers });
  } catch (e) {
    Object.assign(entry, { status: '通信失敗', ms: Date.now() - entry.at });
    logNet(entry);
    const err = new Error(`通信できませんでした。電波の状態や中継のURLを確認してください。\n（${e.message}）`);
    err.retryable = true;
    throw err;
  }
  Object.assign(entry, { status: resp.status, ms: Date.now() - entry.at });
  logNet(entry);
  if (!resp.ok) await fail(resp);
  return resp.json();
}

// 会話を Interactions API の形（role と content の並び）にする。続けて同じ話し手が来たら1つにまとめる
function toTurns(messages) {
  const out = [];
  for (const m of messages) {
    const parts = [...(m.text ? [{ type: 'text', text: m.text }] : []), ...(m.images || []).map((i) => ({ type: 'image', data: i.data, mime_type: i.mime }))];
    if (!parts.length) continue;
    const role = m.role === 'assistant' ? 'model' : 'user';
    if (out.at(-1)?.role === role) out.at(-1).content.push(...parts);
    else out.push({ role, content: parts });
  }
  return out;
}
const flatten = (messages) => messages.filter((m) => m.text).map((m) => `【${m.role === 'assistant' ? 'AI' : 'ユーザー'}】\n${m.text}`).join('\n\n');

export async function deferredCreate(conn, { system, messages }) {
  const pairs = maskPairs;
  const sys0 = pairs.length ? maskText(system || '', pairs) : (system || '');
  const sys = maskOpts.keepHint ? [sys0, maskOpts.keepHint].filter(Boolean).join('\n\n') : sys0;
  const msgs = messages.map((m) => ({ ...m, text: pairs.length ? maskText(m.text || '', pairs) : (m.text || '') }));
  const config = {};
  if (num(conn.temperature) !== undefined) config.temperature = num(conn.temperature);
  if (num(conn.maxTokens) !== undefined) config.max_output_tokens = num(conn.maxTokens);
  const body = (input) => ({ model: conn.model.trim(), input, ...(sys ? { system_instruction: sys } : {}), ...(Object.keys(config).length ? { generation_config: config } : {}) });
  try {
    const data = await relay(conn, '/interactions', 'POST', body(toTurns(msgs)), '遅延で送る');
    return { id: data.id, status: data.status, flat: false };
  } catch (e) {
    if (e.status !== 400) throw e;
    // 会話の並びの形を受け付けなかったときは、1つの文章にまとめて送り直す
    const data = await relay(conn, '/interactions', 'POST', body(flatten(msgs)), '遅延で送る（まとめ）');
    return { id: data.id, status: data.status, flat: true };
  }
}
export const deferredGet = (conn, id) => relay(conn, `/interactions/${encodeURIComponent(id)}`, 'GET', null, '遅延の様子を見る');
export const deferredCancel = (conn, id) => relay(conn, `/interactions/${encodeURIComponent(id)}/cancel`, 'POST', {}, '遅延の取り消し');

// 届いた結果から、本文・思考・使用量・エラーを取り出す（伏せ字は元に戻す）
export function deferredResult(data) {
  let text = typeof data.output_text === 'string' ? data.output_text : '';
  let thought = '';
  for (const step of data.steps || []) {
    for (const c of step.content || []) {
      if (c.type !== 'text' || !c.text) continue;
      if (step.type === 'thought' || c.thought) thought += c.text;
      else if (!data.output_text) text += c.text;
    }
  }
  const u = data.usage || {};
  return {
    status: data.status || '',
    text: unmaskText(text),
    thought: unmaskText(thought),
    usage: { in: u.total_input_tokens || 0, out: u.total_output_tokens || 0, think: u.total_thought_tokens || u.total_reasoning_tokens || 0, cached: u.total_cached_tokens || 0 },
    error: data.error?.message || (typeof data.error === 'string' ? data.error : ''),
  };
}

// Vertex の呼び先。
// ・リージョンを指定しない：プロジェクトを入れない短い形（キーの持ち主のプロジェクトの既定の場所で動く）
// ・リージョンを指定する：projects/プロジェクト/locations/リージョン の形。プロジェクトがまだ分からないときは短い形で一度呼び、
//   「モデルが見つからない」エラー文に出るプロジェクト番号を覚えて、指定のリージョンでやり直す
export function vertexUrl(conn, model) {
  const short = `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:streamGenerateContent?alt=sse`;
  const loc = (conn.location || '').trim();
  const project = projectFor(conn);
  if (!loc || !project) return short;
  const host = loc === 'global' ? 'aiplatform.googleapis.com' : loc === 'us' ? 'aiplatform.us.rep.googleapis.com' : loc === 'eu' ? 'aiplatform.eu.rep.googleapis.com' : `${loc}-aiplatform.googleapis.com`;
  return `https://${host}/v1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(loc)}/publishers/google/models/${model}:streamGenerateContent?alt=sse`;
}

async function* gemini(conn, { system, messages, signal, json, purpose, session }) {
  const model = encodeURIComponent(conn.model.trim());
  // Gemini（AI Studio）は、接続先URLを指定すれば同じ形式の別の入口（中継など）にもつなげる
  const googleBase = (conn.geminiBaseUrl || '').trim().replace(/\/+$/, '') || GEMINI_BASE_URL;
  const url = conn.type === 'vertex' ? vertexUrl(conn, model) : `${googleBase}/models/${model}:streamGenerateContent?alt=sse`;

  const generationConfig = {};
  if (json) generationConfig.responseMimeType = 'application/json';
  if (num(conn.temperature) !== undefined) generationConfig.temperature = num(conn.temperature);
  if (num(conn.maxTokens) !== undefined) generationConfig.maxOutputTokens = num(conn.maxTokens);
  const thinking = {};
  if (conn.thinkMode === 'budget' && num(conn.thinkBudget) !== undefined) thinking.thinkingBudget = num(conn.thinkBudget);
  if (conn.thinkMode === 'level' && conn.thinkLevel) thinking.thinkingLevel = conn.thinkLevel.toUpperCase();
  if (conn.showThoughts) thinking.includeThoughts = true;
  if (Object.keys(thinking).length) generationConfig.thinkingConfig = thinking;

  const body = {
    contents: messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [...(m.text ? [{ text: m.text }] : []), ...m.images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.data } }))],
    })),
    generationConfig,
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (conn.safety && conn.safety !== 'default') {
    body.safetySettings = [
      'HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH',
      'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT',
    ].map((category) => ({ category, threshold: conn.safety }));
  }

  const resp = await post(url, { 'x-goog-api-key': conn.apiKey.trim(), ...sessionHeader(conn, session) }, body, signal, { purpose, conn: conn.name });
  for await (const chunk of sse(resp)) {
    if (chunk.error) throw new Error(`エラー\n${chunk.error.message || JSON.stringify(chunk.error)}`);
    const block = chunk.promptFeedback?.blockReason;
    if (block) yield { notice: `入力が${BLOCK_REASONS[block] || block}`, stopped: block };
    const u = chunk.usageMetadata;
    if (u) yield { usage: { in: u.promptTokenCount || 0, out: u.candidatesTokenCount || 0, think: u.thoughtsTokenCount || 0, cached: u.cachedContentTokenCount || 0 } };
    const cand = chunk.candidates?.[0];
    for (const part of cand?.content?.parts || []) {
      if (!part.text) continue;
      yield part.thought ? { thought: part.text } : { text: part.text };
    }
    const fin = cand?.finishReason;
    if (fin && fin !== 'STOP') yield { notice: BLOCK_REASONS[fin] || `終了理由: ${fin}`, ...(fin !== 'MAX_TOKENS' ? { stopped: fin } : {}) };
  }
}

async function* openai(conn, { system, messages, signal, json, purpose, session }) {
  const base = (conn.baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const body = {
    model: conn.model.trim(),
    stream: true,
    stream_options: { include_usage: true },
    ...(json ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      ...messages.map((m) => ({
        role: m.role,
        content: m.images.length
          ? [...(m.text ? [{ type: 'text', text: m.text }] : []), ...m.images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } }))]
          : m.text,
      })),
    ],
  };
  if (num(conn.temperature) !== undefined) body.temperature = num(conn.temperature);
  if (num(conn.maxTokens) !== undefined) body.max_tokens = num(conn.maxTokens);
  if (conn.thinkMode === 'budget' && num(conn.thinkBudget) !== undefined) body.reasoning = { max_tokens: num(conn.thinkBudget) };
  if (conn.thinkMode === 'level' && conn.thinkLevel) body.reasoning = { effort: conn.thinkLevel };

  const call = () => post(`${base}/chat/completions`, { Authorization: `Bearer ${conn.apiKey.trim()}`, ...sessionHeader(conn, session) }, body, signal, { purpose, conn: conn.name });
  let resp;
  try { resp = await call(); } catch (e) {
    // 使用量の報告指定（stream_options）を受け付けない互換サーバー向けに、外してもう一度
    if (e.name === 'AbortError' || !/stream_options|include_usage/i.test(e.message)) throw e;
    delete body.stream_options;
    resp = await call();
  }
  for await (const chunk of sse(resp)) {
    if (chunk.error) throw new Error(`エラー\n${chunk.error.message || JSON.stringify(chunk.error)}`);
    const u = chunk.usage;
    if (u) yield { usage: { in: u.prompt_tokens || 0, out: u.completion_tokens || 0, think: u.completion_tokens_details?.reasoning_tokens || 0, cached: u.prompt_tokens_details?.cached_tokens || 0 } };
    const choice = chunk.choices?.[0];
    const d = choice?.delta || {};
    const thought = d.reasoning || d.reasoning_content;
    if (thought && conn.showThoughts) yield { thought };
    if (d.content) yield { text: d.content };
    if (choice?.finish_reason === 'length') yield { notice: BLOCK_REASONS.MAX_TOKENS };
    if (choice?.finish_reason === 'content_filter') yield { notice: BLOCK_REASONS.SAFETY, stopped: 'SAFETY' };
  }
}

async function* dummy(conn, { messages, signal, json, sample }) {
  const last = messages.at(-1)?.text || '';
  const text = (json && sample) || conn.dummyText?.trim() || `これはダミーAIの返事です。通信はしていません。\n\n受け取った文章（${messages.length}件目）:\n${last}`;
  for (let i = 0; i < text.length; i += 4) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    await new Promise((r) => setTimeout(r, 30));
    yield { text: text.slice(i, i + 4) };
  }
}

// ---------- 伏せ字（送る前に置き換え、受け取ったら戻す） ----------
// 辞書の「元の言葉 → 置き換える言葉」を、AIに送る直前だけ置き換える。返ってきた文章は、画面に出す前に元へ戻す。
// 画面・保存・書き出しは元の言葉のまま。置き換えるのは送る文章だけ（画像の中の文字は対象外）。
// あわせて、日本語の語句のあいだに入った不要な「_」（表記ゆれ・区切り表記）を取り除く整形や、区切り表記の自動収集も選べる。
const IS_WORD = /[\u3005\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF10-\uFF5A]/;
const JOINED_SPLIT = /([\u3005\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF10-\uFF5A])_(?=[\u3005\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF10-\uFF5A])/g;
const JOINED_WORD = /[\u3005\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF10-\uFF5A](?:_[\u3005\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF10-\uFF5A])+/g;

let maskPairs = [];
let maskOpts = { cleanJoiners: false, autoLearn: false, keepHint: '' };
let maskLearned = null;
export function onMaskLearned(fn) { maskLearned = fn; }
export function setMasks(list, opts = {}) {
  maskPairs = (list || []).filter((x) => x.on !== false && x.from?.trim() && x.to?.trim() && x.from.trim() !== x.to.trim())
    .map((x) => [x.from.trim(), x.to.trim()]);
  maskOpts = { cleanJoiners: !!opts.cleanJoiners, autoLearn: !!opts.autoLearn, keepHint: opts.keepHint || '' };
}
// 長い言葉から順に、いったん目印に替えてから最後にまとめて差し替える。
// 置き換え先が別の元の言葉と同じでも、二重に置き換わらない（「A→B」「B→C」で A が C にならない）。
function swap(text, pairs) {
  let t = text || '';
  if (!pairs.length || !t) return t;
  const sorted = [...pairs].sort((p, q) => q[0].length - p[0].length);
  sorted.forEach(([from], i) => { t = t.split(from).join(`\u0000${i}\u0000`); });
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => sorted[i][1]);
}
export const maskText = (text, pairs = maskPairs) => swap(text, pairs);
export const unmaskText = (text, pairs = maskPairs, clean = maskOpts.cleanJoiners) => {
  const t = swap(text, pairs.map(([from, to]) => [to, from]));
  return clean ? t.replace(JOINED_SPLIT, '$1') : t;
};
function collectJoined(raw) {
  const found = [];
  const seen = new Set();
  for (const m of raw.matchAll(JOINED_WORD)) {
    const to = m[0];
    const from = to.replace(/_/g, '');
    if (from.length >= 2 && from.length <= 30 && !seen.has(from)) {
      seen.add(from);
      found.push({ from, to });
    }
  }
  return found;
}
// 少しずつ届く文章を戻す。前から順に、確定できた分だけを元に戻して出す。
// まだ完成していない置き換え後の言葉（to）の途中は、次の文字が届くまで保留する。
// 置き換え後の言葉どうしが先頭と末尾で重なっても壊れない。
function unmasker(pairs, clean = false) {
  const tos = [...pairs].sort((p, q) => q[1].length - p[1].length);   // 長い言葉から先に照合（最長一致）
  const maxTo = Math.max(0, ...tos.map(([, to]) => to.length));
  let buf = '';
  let prevWord = false;
  const emit = (s) => { if (s) prevWord = IS_WORD.test(s.slice(-1)); return s; };
  const consume = (final) => {
    let out = '';
    let i = 0;
    while (i < buf.length) {
      const hit = tos.find(([, to]) => buf.startsWith(to, i));
      if (hit) { out += emit(hit[0]); i += hit[1].length; continue; }
      const rest = buf.length - i;
      if (!final && rest < maxTo && tos.some(([, to]) => to.length > rest && to.startsWith(buf.slice(i)))) break;
      if (clean && buf[i] === '_' && prevWord) {
        if (!final && i + 1 >= buf.length) break;
        if (i + 1 < buf.length && IS_WORD.test(buf[i + 1])) { i += 1; continue; }
      }
      out += emit(buf[i]);
      i += 1;
    }
    buf = buf.slice(i);
    return out;
  };
  return { push(chunk) { buf += chunk; return consume(false); }, flush() { return consume(true); } };
}

async function* unmaskStream(gen, pairs, opts = {}) {
  const text = unmasker(pairs, opts.cleanJoiners);
  const thought = unmasker(pairs, opts.cleanJoiners);
  let rawText = '';
  let rawThought = '';
  try {
    for await (const ev of gen) {
      const out = { ...ev };
      if (ev.text) { if (opts.autoLearn) rawText += ev.text; out.text = text.push(ev.text); }
      if (ev.thought) { if (opts.autoLearn) rawThought += ev.thought; out.thought = thought.push(ev.thought); }
      if (out.text === '') delete out.text;
      if (out.thought === '') delete out.thought;
      if (Object.keys(out).length) yield out;
    }
    const t = text.flush();
    const th = thought.flush();
    if (t || th) yield { ...(t ? { text: t } : {}), ...(th ? { thought: th } : {}) };
  } finally {
    if (opts.autoLearn && maskLearned) {
      const found = collectJoined(`${rawText}\n${rawThought}`);
      if (found.length) maskLearned(found);
    }
  }
}

export function streamChat(conn, req) {
  const pairs = maskPairs;
  const opts = maskOpts;
  if (pairs.length || opts.cleanJoiners || opts.autoLearn || opts.keepHint) {
    const sys = pairs.length ? maskText(req.system || '', pairs) : (req.system || '');
    const system = opts.keepHint ? [sys, opts.keepHint].filter(Boolean).join('\n\n') : sys;
    const messages = pairs.length ? req.messages.map((m) => ({ ...m, text: maskText(m.text || '', pairs) })) : req.messages;
    return unmaskStream(streamChatRaw(conn, { ...req, system, messages }), pairs, opts);
  }
  return streamChatRaw(conn, req);
}

// OpenCode Go は、会話ごとに変わらないID（x-opencode-session）を求める（同じ会話を同じ先へ回して、キャッシュを効かせるため）。
// 接続先で「会話ごとのIDを付ける」をオンにしたときだけ付ける（ほかの接続先は、知らないヘッダーがあると通信を断ることがある）。
// ID はチャットの id。チャットの外から呼ぶとき（接続テストなど）は、開いているチャットの id を使う。
let currentSession = '';
export function setSession(id) { currentSession = id || ''; }
const sessionHeader = (conn, session) => (conn.sendSession ? { 'x-opencode-session': session || currentSession || 'narra' } : {});

function streamChatRaw(conn, req) {
  if (!conn) throw new Error('接続先がありません。歯車のマークの設定 →「接続先」で追加してください。');
  const merged = [];
  for (const m of req.messages) {
    if (!m.text && !m.images?.length) continue;
    const prev = merged.at(-1);
    if (prev?.role === m.role) {
      prev.text = [prev.text, m.text].filter(Boolean).join('\n\n');
      prev.images = [...prev.images, ...(m.images || [])];
    } else merged.push({ role: m.role, text: m.text || '', images: [...(m.images || [])] });
  }
  req = { ...req, messages: merged };
  if (conn.type === 'dummy') return dummy(conn, req);
  if (!conn.apiKey?.trim()) throw new Error('APIキーが入力されていません。歯車のマークの設定 →「接続先」で入力してください。');
  if (!conn.model?.trim()) throw new Error('モデル名が入力されていません。歯車のマークの設定 →「接続先」で入力してください。');
  if (conn.type === 'openai') return openai(conn, req);
  return conn.type === 'vertex' ? vertexLearning(conn, req) : gemini(conn, req);
}

// Vertex でリージョンを指定しているのにプロジェクトがまだ分からないとき：
// 「モデルが見つからない」エラーの文面からプロジェクト番号を拾い、指定のリージョンでもう一度送る。
// どの機能（返事・要約・翻訳・スマホ・AI整理・接続テスト）から呼んでも同じように働く。
let projectLearned = null;
export function onProjectLearned(fn) { projectLearned = fn; }
async function* vertexLearning(conn, req) {
  let got = false;
  try {
    for await (const ev of gemini(conn, req)) { if (ev.text || ev.thought) got = true; yield ev; }
  } catch (e) {
    if (got || !e.vertexProject || !(conn.location || '').trim() || projectFor(conn)) throw e;
    conn.project = e.vertexProject;
    conn.projectFor = keyTag(conn.apiKey);
    conn.projectSrc = 'auto';
    projectLearned?.(conn);
    yield* gemini(conn, req);
  }
}

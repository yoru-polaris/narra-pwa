import { db, uid } from './db.js';
import { streamChat, probeDeferred, setSession, CONN_TYPES, DEFAULT_BASE_URL, GEMINI_BASE_URL, readNetLog, clearNetLog, keyTag, projectFor, vertexUrl, onProjectLearned, setMasks, maskText, onMaskLearned } from './api.js';
import { initPhone } from './phone.js';
import { initArt, ART_DEFAULTS } from './art.js';
import { initSnips, sentences } from './snips.js';
import { initDeferred } from './deferred.js';
import { DEFAULT_INSERTS } from './inserts.js';
import { GUIDE, GUIDE_PROMPTS } from './guide.js';

const $ = (s) => document.querySelector(s);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

// 線画アイコン（絵文字は端末ごとに見た目が変わるので使わない）
const ICONS = {
  pencil: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
  branch: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  summary: 'M17 10H3M21 6H3M21 14H3M13 18H3',
  fold: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  unfold: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  copy: 'M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  save: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  trash: 'M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  ai: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  image: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 16l-5-5-9 9',
  clip: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
  gauge: 'M12 21a9 9 0 1 1 9-9M12 12l5-3M3 12h2M12 3v2',
  pin: 'M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  play: 'M7 4l13 8-13 8z',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  radioOn: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  radioOff: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  boxOn: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 12l3 3 5-6',
  boxOff: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
};

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

// ---------- 状態 ----------
const S = {
  settings: { connections: [], activeConnId: null, showImages: true, lastPromptId: null, lastChatId: null, lastCharIds: [],
    summary: { connId: '', model: '', auto: false, threshold: 40, keep: 10 },
    ui: { theme: 'auto', fontSize: '16', enterSend: false, followStream: false, showTimer: true, skipDeleteConfirm: false,
      kbGap: 'auto', retries: '3', retryBlocked: false, retryPrompt: '', replaceUser: true, toolsMode: 'always', toolColors: true, toolStyle: '', compactTools: false, showMeta: true, font: 'gothic', lineHeight: '1.75', paper: false, readFoldUser: true, scrollbar: true, continueText: '続きを書いてください。', imgBase: '', imgExt: '.avif', bgVeil: 70, bubbleAlpha: 85 } },
  prompts: [],
  chars: [],
  chats: [],
  chat: null,
  msgs: new Map(),  // openChat で MsgMap に差し替える
  busy: false,
  pending: [],
  abort: null,
  error: '',
  editing: null,
  tab: 'conn',
  openCard: null,
};

const saveSettings = () => db.kvSet('settings', S.settings);
const activeConn = () => S.settings.connections.find((c) => c.id === S.settings.activeConnId);
const modelLabel = (c) => (!c ? 'モデル未選択' : c.type === 'dummy' ? 'ダミーAI' : c.model || 'モデル未選択');

// 接続先の色と略称。接続先が増えても、どこにつないでいるか見分けられるように、色と略称をいつもセットで出す
const CONN_COLORS = [['#3b6ea5', '青'], ['#2e8b57', '緑'], ['#c2476a', '桃'], ['#d98324', '橙'], ['#7b5ea7', '紫'], ['#1a9aa0', '青緑'], ['#a0522d', '茶'], ['#6b7280', '灰']];
const connColor = (c) => c?.color || CONN_COLORS[Math.max(0, S.settings.connections.indexOf(c)) % CONN_COLORS.length][0];
const connShort = (c) => (c?.short || '').trim() || (c?.type === 'dummy' ? 'ダミー' : (c?.name || '').trim().slice(0, 4)) || '？';
const connDot = (c) => h('span', { class: 'cdot', style: `background:${connColor(c)}` });
const connBadge = (c) => h('span', { class: 'cbadge', style: `background:${connColor(c)}`, text: connShort(c) });

// 最近使った組み合わせ（接続先＋モデル）と、★を付けたもの。モデルを選ぶ画面のいちばん上に出す
function noteRecent(c) {
  if (!c || c.type === 'dummy' || !c.model) return;
  const list = (S.settings.recentModels || []).filter((r) => !(r.connId === c.id && r.model === c.model));
  S.settings.recentModels = [{ connId: c.id, model: c.model }, ...list].slice(0, 5);
}
const isFav = (c, model) => (S.settings.favModels || []).some((r) => r.connId === c.id && r.model === model);
function toggleFav(c, model) {
  const list = S.settings.favModels || [];
  S.settings.favModels = isFav(c, model) ? list.filter((r) => !(r.connId === c.id && r.model === model)) : [...list, { connId: c.id, model }];
  saveSettings();
}

const THEMES = {
  auto: ['自動', 'linear-gradient(90deg,#3b6ea5 50%,#2a2d33 50%)'],
  kinari: ['生成り', '#3b6ea5'], aizumi: ['藍墨', '#26437a'], sora: ['空', '#1f78b4'], matcha: ['抹茶', '#3d6b2a'], wakakusa: ['若草', '#5f8f2f'],
  sakura: ['桜', '#c2476a'], beni: ['紅', '#a3263c'], sumire: ['菫', '#6a45b0'], sepia: ['セピア', '#8a5c24'],
  sumi: ['墨', '#2a2d33'], aiyo: ['藍夜', '#24345c'], azuki: ['小豆', '#5a2f3c'], yozakura: ['夜桜', '#4a2450'],
};

function applyUi() {
  const ui = S.settings.ui;
  const root = document.documentElement;
  if (ui.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = ui.theme;
  root.style.setProperty('--msg-size', `${ui.fontSize}px`);
  root.style.setProperty('--body-font', ui.font === 'mincho' ? '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Noto Serif JP", serif' : 'inherit');
  root.style.setProperty('--body-lh', ui.lineHeight || '1.75');
  $('#messages').classList.toggle('paper', !!ui.paper);
  fitViewport();
  root.style.setProperty('--veil', `${ui.bgVeil}%`);
  root.style.setProperty('--bubble-alpha', `${ui.bubbleAlpha}%`);
  const color = getComputedStyle($('#topbar')).backgroundColor;
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => { m.content = color; m.removeAttribute('media'); });
}

const promptOf = (id) => S.prompts.find((p) => p.id === id);
// このチャットで使うプロンプト（いくつでも。選んだ順）。以前の形式（promptId 1つ）も読む。
const promptIdsOf = (chat) => (chat?.promptIds || (chat?.promptId ? [chat.promptId] : [])).filter((id) => promptOf(id));
const promptsOf = (chat) => promptIdsOf(chat).map(promptOf);

const DEFAULT_MODELS = ['gemini-3.1-pro-preview', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-4-carbon'];

function newConn() {
  return {
    id: uid(), name: 'Vertex AI', type: 'vertex', apiKey: '', baseUrl: '', model: DEFAULT_MODELS[0], models: [...DEFAULT_MODELS],
    temperature: '', maxTokens: '', thinkMode: 'none', thinkBudget: '', thinkLevel: 'high',
    showThoughts: false, safety: 'default', location: '', project: '', fallbackModel: '',
  };
}

const CHAR_TYPES = { char: '登場人物', hero: '主人公（自分が演じる・語る人物）', world: '世界設定', doc: '資料（まるごと読み込む）' };
// チャットの種類。種類ごとに「この話の設定」の並びと、AIへの決まりが変わる。
const KINDS = {
  story: { name: '物語', desc: 'いつものロールプレイ・小説。主人公と相手役を選んで進めます。' },
  plain: { name: 'ふつうのチャット', desc: '設定なしで、普通にAIと話します。用意したプロンプトを選んで付けることもできます。' },
  group: { name: 'グループ会話', desc: '何人かを同じ場に集めます。主人公カードも参加者にでき、別の話を経た状態の人物も呼べます。' },
  consult: { name: '相談', desc: 'キャラや話について作者目線で相談します。ロールプレイはしません。' },
};
const kindOf = (chat) => (KINDS[chat?.kind] ? chat.kind : 'story');
const isPerson = (c) => !!c && c.type !== 'world' && c.type !== 'doc';
// このチャットで使うカード（登場人物・世界設定・資料。グループ・相談では主人公カードを参加者として含むこともある）。主人公として選んだカードは除く。
const chatChars = (chat) => (chat.charIds || []).map((id) => S.chars.find((c) => c.id === id)).filter((c) => c && c.id !== chat.heroId);
// 人物だけ（世界設定・資料を除く）
const chatPeople = (chat) => chatChars(chat).filter(isPerson);

// 別の話から呼んだ人物。カードに、その話での変化を重ねた状態で登場させる。
// guests: [{ id, cardId, from（元のチャットの id）, label（AIに見せる名前）, story（元の話のあらすじも読ませるか） }]
function guestsOf(chat) {
  return (chat.guests || []).map((g) => {
    const card = S.chars.find((c) => c.id === g.cardId);
    if (!card) return null;
    const src = S.chats.find((c) => c.id === g.from) || null;
    return { ...g, card, src, name: g.label?.trim() || card.name || '（名前なし）', notes: src?.charNotes?.[g.cardId]?.trim() || '' };
  }).filter(Boolean);
}
const guestLabel = (card, src) => `${card.name || '（名前なし）'}（${(src?.title || '無題の話').slice(0, 16)}の後）`;

// このチャットでのその人物の変化（「キャラの変化を記録する」で書いたもの）
const notesOf = (chat, id) => chat?.charNotes?.[id]?.trim() || '';

// 人物1人ぶんの文章。カードの核と、どの話でも使う変化と、その話での変化を重ねる。
function personText(card, notes, notesFrom) {
  return [
    card.core || '',
    card.growth?.trim() && `### これまでの変化（どの話でも）\n${card.growth.trim()}`,
    notes && `### ${notesFrom ? `「${notesFrom}」での変化` : 'この話での変化'}\n${notes}`,
  ].filter(Boolean).join('\n');
}

// このチャットの主人公。保存したカードか、この話だけの主人公（custom）。なければ null。
function heroOf(chat) {
  if (!chat) return null;
  if (chat.heroId === 'custom') {
    const hc = chat.heroCustom || {};
    return hc.name?.trim() || hc.text?.trim() ? { name: hc.name?.trim() || '主人公', text: hc.text || '' } : null;
  }
  const card = S.chars.find((c) => c.id === chat.heroId && c.type === 'hero');
  return card ? { name: card.name || '主人公', text: personText(card, notesOf(chat, card.id)), card } : null;
}

// 以前の形式（主人公も charIds に入っていた）を、主人公＝heroId に分ける
function normalizeChat(chat) {
  if (chat.heroId === undefined) {
    const ids = chat.charIds || [];
    const isHero = (id) => S.chars.find((c) => c.id === id)?.type === 'hero';
    chat.heroId = ids.find(isHero) ?? null;
    chat.charIds = ids.filter((id) => !isHero(id));
  }
  return chat;
}

// {{user}} {{char}} と、単独の「User」を、選んでいる主人公・登場人物の名前に置き換える
function fillNames(chat, text) {
  const hero = heroOf(chat)?.name;
  const cast = chatPeople(chat)[0]?.name || guestsOf(chat)[0]?.name;
  if (cast) text = text.replace(/\{\{char\}\}/gi, () => cast);
  if (hero) {
    text = text.replace(/\{\{user\}\}/gi, () => hero);
    if (S.settings.ui.replaceUser) text = text.replace(/(^|[^A-Za-z])User(?![A-Za-z])/g, (_, pre) => pre + hero);
  }
  return text;
}

// プロンプトとキャラ表から、AIに渡すシステムプロンプトを組み立てる。
// 「詳細」は、直近の会話に名前かキーワードが出たキャラの分だけ入れる。
// 要約が有効なら、path のうち何件目までが要約済みかを返す（無効・対象外なら 0）
function summaryCut(chat, path) {
  const sum = chat.summary;
  if (!sum?.text?.trim() || chat.summaryOn === false) return 0;
  const i = path.findIndex((m) => m.id === sum.uptoId);
  return i >= 0 && i < path.length - 1 ? i + 1 : 0;
}

// システムプロンプトの組み立て。opts.forExport のときは、プロンプトと種類ごとの決まりを外し、詳細をすべて入れる（AIに読ませる書き出し用）。
function buildSystem(chat, recentText, summaryText, refsText = '', opts = {}) {
  const kind = kindOf(chat);
  const promptText = opts.forExport ? '' : promptsOf(chat).map((p) => p.text?.trim()).filter(Boolean).join('\n\n');
  const parts = [];
  if (!opts.forExport) {
    // 相談では、選んだプロンプトを「資料」と取り違えないよう、守ってほしい指示として見出しを付ける
    const auto = chat.autoRules !== false;   // 相談・グループ会話の決まりを自動で入れるか
    if (kind === 'consult') parts.push(auto && GUIDE_PROMPTS.consult.text, promptText && (auto ? `# この相談で守ってほしいこと（作者からの指示。資料ではありません）\n\n${promptText}` : promptText));
    else if (kind === 'group') parts.push(promptText, auto && !promptText.includes(GUIDE_PROMPTS.group.text.split('\n')[0]) && `# グループ会話の決まり\n${GUIDE_PROMPTS.group.text}`);
    else parts.push(promptText);
  }
  const loaded = [];
  const block = (c, name = c.name, notes = '', notesFrom = '') => {
    let text = `## ${name}\n${personText(c, notes, notesFrom)}`.trim();
    const keys = [name, c.name, ...(c.keywords || '').split(/[,、，\n]+/)].map((k) => (k || '').trim()).filter(Boolean);
    if (c.detail?.trim() && (opts.forExport || c.alwaysDetail || keys.some((k) => recentText.includes(k)))) {
      text += `\n${c.detail.trim()}`;
      if (!c.alwaysDetail && !opts.forExport) loaded.push(name);
    }
    return text;
  };
  const cards = chatChars(chat);
  const hero = heroOf(chat);
  const world = cards.filter((c) => c.type === 'world').map((c) => block(c));   // 世界設定を先に（読み込んだ詳細の並びを、送る順に合わせる）
  const people = [
    ...cards.filter(isPerson).map((c) => block(c, c.name, notesOf(chat, c.id))),
    ...guestsOf(chat).map((g) => block(g.card, g.name, g.notes, g.src && g.src.id !== chat.parentChatId ? g.src.title || '無題の話' : '')),
  ];
  const docs = cards.filter((c) => c.type === 'doc').map((c) => block(c));
  if (world.length) parts.push(`# 世界設定\n\n${world.join('\n\n')}`);
  if (hero && kind !== 'consult' && kind !== 'plain') parts.push(`# 主人公（ユーザーが演じる・語る人物）\n\n## ${hero.name}\n${hero.text}`.trim());
  if (people.length) parts.push(`${kind === 'consult' ? '# 見てほしいキャラクター（資料）' : kind === 'group' ? '# この場にいる登場人物' : '# 登場人物'}\n\n${people.join('\n\n')}`);
  if (docs.length) parts.push(`# 資料\n\n${docs.join('\n\n')}`);
  if (refsText) parts.push(`# ${kind === 'consult' ? '読んでほしい話（資料）' : 'ほかの話（読ませた資料。このチャットとは別の物語です）'}\n\n${refsText}`);
  if (chat.note?.trim()) parts.push(`# ${{ group: '場の状況', consult: '相談の前提', plain: '前提' }[kind] || '今回の話'}\n\n${chat.note.trim()}`);
  if (summaryText) parts.push(`# これまでのあらすじ\n\n${summaryText.trim()}`);
  return { system: fillNames(chat, parts.filter(Boolean).join('\n\n')), loaded };
}

// 新しいチャットは、今開いているチャットの選び方（プロンプト・主人公・登場人物）を引き継ぐ。
// 開いているチャットがなければ、最後に選んだものを使う。種類が違うときは、主人公と人物は引き継がない。
function blankChat(kind = 'story') {
  const from = S.chat && kindOf(S.chat) === kind ? normalizeChat(S.chat) : null;
  const remembered = S.settings.lastPromptsByKind?.[kind] || (kind === 'story' ? S.settings.lastPromptIds || [S.settings.lastPromptId] : []);
  const promptIds = (from ? promptIdsOf(from) : remembered).filter((id) => promptOf(id));
  const charIds = (from ? from.charIds || [] : kind === 'story' ? S.settings.lastCharIds || [] : [])
    .filter((id) => S.chars.some((c) => c.id === id && (kind !== 'story' || c.type !== 'hero')));
  const lastHero = from ? from.heroId : kind === 'story' ? S.settings.lastHeroId : null;
  const heroId = kind !== 'plain' && kind !== 'consult' && S.chars.some((c) => c.id === lastHero && c.type === 'hero') && !charIds.includes(lastHero) ? lastHero : null;   // この話だけの主人公は引き継がない
  return { id: uid(), kind, title: '', promptIds, promptId: promptIds[0] || null, charIds, heroId, createdAt: Date.now(), updatedAt: Date.now(), leafId: null };
}

// ---------- 会話の木 ----------
// 親ごとの子メッセージ一覧。メッセージの追加・削除があったときだけ作り直す。
let kidsIndex = null;
class MsgMap extends Map {
  set(k, v) { kidsIndex = null; return super.set(k, v); }
  delete(k) { kidsIndex = null; return super.delete(k); }
}
function childrenOf(parentId) {
  if (!kidsIndex) {
    kidsIndex = new Map();
    for (const m of S.msgs.values()) {
      const key = m.parentId ?? null;
      if (!kidsIndex.has(key)) kidsIndex.set(key, []);
      kidsIndex.get(key).push(m);
    }
    for (const list of kidsIndex.values()) list.sort((a, b) => a.createdAt - b.createdAt);
  }
  return kidsIndex.get(parentId ?? null) || [];
}

function pathTo(id) {
  const out = [];
  while (id) {
    const m = S.msgs.get(id);
    if (!m) break;
    out.unshift(m);
    id = m.parentId;
  }
  return out;
}

function deepest(id) {
  for (;;) {
    const kids = childrenOf(id);
    if (!kids.length) return id;
    id = kids[kids.length - 1].id;
  }
}

function subtree(id) {
  const ids = [id];
  for (let i = 0; i < ids.length; i++) for (const k of childrenOf(ids[i])) ids.push(k.id);
  return ids;
}

async function saveChat() {
  S.chat.updatedAt = Date.now();
  if (!S.chats.includes(S.chat)) S.chats.unshift(S.chat);
  S.settings.lastChatId = S.chat.id;
  await Promise.all([db.put('chats', S.chat), saveSettings()]);
}

// 書きかけの入力を、チャットごとにこの端末へ残す（送信前にアプリを閉じても消えないように）
const draftKey = (id) => `sousaku:draft:${id}`;
function saveDraft() {
  if (!S.chat) return;
  try {
    const v = $('#input').value;
    if (v.trim()) localStorage.setItem(draftKey(S.chat.id), v); else localStorage.removeItem(draftKey(S.chat.id));
  } catch { /* 保存できない環境では何もしない */ }
}
function loadDraft() {
  let v = '';
  try { v = localStorage.getItem(draftKey(S.chat.id)) || ''; } catch { /* 読めなければ空 */ }
  $('#input').value = v;
  resizeInput();
}
let draftTimer = 0;

// 長い会話でも重くならないよう、画面に出すのは直近 PAGE 件だけにする（上のボタンで追加表示）
const PAGE = 60;

async function openChat(chat) {
  if (S.chat) saveDraft();
  S.abort?.abort();
  S.gen = null;          // 生成中だった分は、ここで手放す（後片付けは向こうで静かに済ませる）
  S.busy = false;
  S.retryNote = '';
  S.retryLast = null;
  S.chat = normalizeChat(chat);
  setSession(chat.id);
  S.error = '';
  S.editing = null;
  S.showCount = PAGE;
  const stored = await db.messagesOf(chat.id);
  S.fileStore = new Map(stored.filter((x) => x.files).map((x) => [x.id, x.files]));   // 枝どうしで共有する添付
  S.msgs = new MsgMap(stored.filter((x) => !x.deletedAt).map((x) => [x.id, x]));
  kidsIndex = null;
  if (S.chats.includes(chat)) { S.settings.lastChatId = chat.id; saveSettings(); }
  loadDraft();
  render();
  scrollBottom();
  applyBg();
}

// ---------- 表示 ----------
const IMG_URL = /(?:!\[[^\]]*\]\()?(https?:\/\/[^\s<>"'()（）「」【】]+?\.(?:avif|webp|png|jpe?g|gif))\)?/gi;

function expandImages(text) {
  const base = S.settings.ui.imgBase.trim();
  if (!base) return text;
  const ext = S.settings.ui.imgExt.trim();
  return text.replace(/\[\[([^\[\]\n]{1,80})\]\]/g, (_, name) =>
    `${base.replace(/\/?$/, '/')}${name.trim()}${/\.\w{2,5}$/.test(name.trim()) ? '' : ext}`);
}

function picture(url, show) {
  if (!show) {
    const chip = h('button', { class: 'picchip', onclick: () => chip.replaceWith(picture(url, true)) }, icon('image'), '画像を表示');
    return chip;
  }
  let src = url;
  try { src = encodeURI(decodeURI(url)); } catch { /* そのまま使う */ }
  const img = h('img', {
    class: 'pic', src, alt: '', loading: 'lazy',
    onclick: () => img.replaceWith(picture(url, false)),
    onerror: () => img.replaceWith(h('span', { class: 'hint', text: `（画像を読み込めません: ${url}）` })),
  });
  return img;
}

function richText(text) {
  text = expandImages(text);
  const frag = document.createDocumentFragment();
  const plain = (s) => {
    s.split(/\*\*(.+?)\*\*/s).forEach((part, i) => {
      if (part) frag.append(i % 2 ? h('strong', { text: part }) : part);
    });
  };
  let last = 0;
  for (const m of text.matchAll(IMG_URL)) {
    plain(text.slice(last, m.index));
    frag.append(picture(m[1], S.settings.showImages));
    last = m.index + m[0].length;
  }
  plain(text.slice(last));
  return frag;
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 2200);
}

function scrollBottom() {
  const box = $('#messages');
  box.scrollTop = box.scrollHeight;
}

const num = (n) => Number(n || 0).toLocaleString();
// ---------- 換算トークン ----------
// 「入力1トークン何個分か」に直した数。料金表の倍率をモデルごとに登録しておく。
// 出力と思考は同じ倍率（料金表の「出力レスポンス / 推論テキスト」）。
const KNOWN_RATES = { 'gemini-4-neon': { in: 1, cache: 0.05, out: 5 } };
const modelIdOf = (m) => m.modelId || (m.model || '').replace(/（.*）$/, '');
const ratesFor = (id) => S.settings.rates?.[id] || KNOWN_RATES[id] || null;
function converted(u, r) {
  if (!u || !r) return null;
  const cached = u.cached || 0;
  return Math.max(0, u.in - cached) * Number(r.in ?? 1) + cached * Number(r.cache ?? 1) + (u.out + (u.think || 0)) * Number(r.out ?? 1);
}
const usageText = (u, m) => {
  const conv = m && converted(u, ratesFor(modelIdOf(m)));
  return `入力 ${num(u.in)}${u.cached ? `（うちキャッシュ ${num(u.cached)}・${Math.round((u.cached / Math.max(1, u.in)) * 100)}％）` : ''} ／ 出力 ${num(u.out)}${u.think ? ` ／ 思考 ${num(u.think)}` : ''} トークン${conv != null ? ` ／ 換算 ${num(Math.round(conv))}` : ''}`;
};

function openNetLog() {
  $('#sheetTitle').textContent = '通信の記録';
  const list = readNetLog().reverse();
  const tm = (t) => new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const day = (t) => new Date(t).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' });
  const recent = list.filter((e) => Date.now() - e.at < 60000);
  $('#sheetBody').replaceChildren(
    h('p', { class: 'hint', text: `AIに送った直近${list.length}件です（新しい順）。送った文章やAPIキーは記録していません。直近1分間に送った回数：${recent.length}回` }),
    h('div', { class: 'netlog' }, list.map((e) => h('div', { class: `netrow ${e.status === 200 ? 'ok' : 'ng'}` },
      h('span', { class: 'when', text: `${day(e.at)} ${tm(e.at)}` }),
      h('span', { class: 'st', text: String(e.status) }),
      h('span', { class: 'what', text: `${e.purpose}・${e.model}` }),
      h('span', { class: 'where', text: `${e.conn ? `${e.conn}・` : ''}${e.host}${e.project ? `・プロジェクト ${e.project}` : ''}${e.masked ? `・伏せ字${e.masked}件` : ''}・${e.kb}KB・${(e.ms / 1000).toFixed(1)}秒` })))),
    !list.length && h('p', { class: 'hint', text: 'まだ記録がありません。' }),
    h('div', { class: 'btnrow' }, h('button', { text: '記録を消す', onclick: () => { clearNetLog(); openNetLog(); } })),
  );
  show('#sheet');
}

function openUsage() {
  $('#sheetTitle').textContent = '使用量';
  const sum = (list) => list.reduce((t, m) => {
    if (!m.usage) return t;
    const conv = converted(m.usage, ratesFor(modelIdOf(m)));
    return { n: t.n + 1, in: t.in + m.usage.in, out: t.out + m.usage.out, think: t.think + m.usage.think, cached: t.cached + m.usage.cached,
      conv: t.conv + (conv || 0), convN: t.convN + (conv != null ? 1 : 0) };
  }, { n: 0, in: 0, out: 0, think: 0, cached: 0, conv: 0, convN: 0 });
  const table = (title, t) => h('div', { class: 'card' },
    h('strong', { text: title }),
    t.n ? h('div', { class: 'usagegrid' },
      h('span', { text: '返事の回数' }), h('b', { text: `${num(t.n)} 回` }),
      h('span', { text: '入力' }), h('b', { text: `${num(t.in)} トークン` }),
      h('span', { text: 'うちキャッシュ' }), h('b', { text: `${num(t.cached)} トークン（${Math.round((t.cached / Math.max(1, t.in)) * 100)}％）` }),
      h('span', { text: '出力' }), h('b', { text: `${num(t.out)} トークン` }),
      h('span', { text: '思考' }), h('b', { text: `${num(t.think)} トークン` }),
      h('span', { class: 'conv', text: '換算' }), h('b', { class: 'conv', text: t.convN ? `${num(Math.round(t.conv))}${t.convN < t.n ? `（${t.convN}回分）` : ''}` : '倍率が未登録' }))
      : h('p', { class: 'hint', text: 'まだ記録がありません（この機能を入れたあとの返事から数えます）。' }));
  const path = pathTo(S.chat.leafId);
  const last = [...path].reverse().find((m) => m.usage);

  // 今のモデルの倍率
  const model = activeConn()?.model || '';
  const rates = (S.settings.rates ||= {});
  const cur = { ...(rates[model] || KNOWN_RATES[model] || { in: '', cache: '', out: '' }) };
  const rateField = (key, label) => {
    const el = h('input', { type: 'number', step: 'any', min: '0', inputMode: 'decimal', value: cur[key] ?? '' });
    el.addEventListener('change', () => {
      cur[key] = el.value;
      if (['in', 'cache', 'out'].every((k) => cur[k] === '' || cur[k] == null)) delete rates[model];
      else rates[model] = { in: Number(cur.in || 1), cache: Number(cur.cache === '' ? cur.in || 1 : cur.cache), out: Number(cur.out || 1) };
      saveSettings();
    });
    return h('label', { class: 'f' }, label, el);
  };
  $('#sheetBody').replaceChildren(...[
    h('p', { class: 'hint', text: 'AIから返ってきた実際の数字です。入力は「毎回送っている量」で、会話が長いほど増えます。キャッシュは、前回と同じ出だしの部分が割引で処理された量です。' }),
    last && h('div', { class: 'card' }, h('strong', { text: '直近の返事' }), h('p', { class: 'hint', text: usageText(last.usage, last) })),
    table('今見ている枝の合計', sum(path)),
    table('このチャット全体（消していない枝すべて）', sum([...S.msgs.values()])),
    model && h('details', { class: 'card' },
      h('summary', { text: `換算の倍率（${model}）${rates[model] || KNOWN_RATES[model] ? '' : '・未登録'}` }),
      h('p', { class: 'hint', text: '換算トークンは「入力1トークン何個分か」に直した数です。料金表の「1 ○○トークン = △ トークン」の △ を入れます。出力と思考は同じ倍率です。モデルを切り替えると、そのモデルの倍率を登録できます。' }),
      h('div', { class: 'rategrid' }, rateField('in', '入力'), rateField('cache', 'キャッシュ読み取り'), rateField('out', '出力・思考')),
      h('p', { class: 'hint', text: 'キャッシュ書き込みの割増は、AIから量が返ってこないため数えていません。' })),
    h('p', { class: 'hint', text: '要約・スマホをのぞく・AI整理で使った分は、ここには含まれません。' }),
  ].filter(Boolean));
  show('#sheet');
}

const openThoughts = new Set();   // 開いている思考の枠（描き直しても開いたままにする）

function messageEl(m, index) {
  const el = h('div', { class: `msg ${m.role}` });
  el.dataset.id = m.id;


  const fold = async () => { m.collapsed = !m.collapsed; render(); await db.put('messages', m); };
  const ui = S.settings.ui;
  const tapTools = (e) => {
    if (ui.toolsMode !== 'tap' || S.busy || e.target.closest('img,button,details,a') || String(getSelection())) return;
    S.toolsFor = S.toolsFor === m.id ? null : m.id;
    render();
  };
  // 読むモードでは、自分の発言を最初はたたんでおく（押すと開く・もう一度押すとたたむ）。保存はしない、見た目だけの開閉
  const readFold = S.reading && ui.readFoldUser && m.role === 'user' && !m.side && !m.collapsed;
  const readShut = readFold && !S.readOpen.has(m.id);
  const toggleRead = (e) => !e.target.closest('img,button,details,a') && !String(getSelection()) && keepReadingPosition(() => { if (S.readOpen.has(m.id)) S.readOpen.delete(m.id); else S.readOpen.add(m.id); render(); });
  const folded = m.collapsed || readShut;
  const bubble = h('div', { class: `bubble ${folded ? 'folded' : ''} ${readShut ? 'readfold' : ''} ${m.side ? 'side' : ''}`, onclick: readFold ? toggleRead : m.collapsed ? (S.busy ? null : fold) : tapTools });
  const face = !m.side && S.faces?.[m.role];
  if (iconUrl(face)) bubble.append(h('div', { class: 'who' }, avatar(face, 'av sm'), face.name));
  if (m.side) bubble.append(h('div', { class: 'sidetag' }, icon('spark'), `番外：${m.sideName || '差し込み'}`));
  const more = S.moreFor === m.id;
  const showInfo = ui.showMeta && (!ui.compactTools || more);
  const metaConn = m.connId && S.settings.connections.length > 1 && S.settings.connections.find((c) => c.id === m.connId);
  if (showInfo) bubble.append(h('div', { class: 'meta' }, metaConn && connDot(metaConn), [`#${index + 1}`, m.model, new Date(m.createdAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' / ')));
  if (folded) {
    bubble.append(h('div', { class: 'body', text: expandImages(m.text).replace(IMG_URL, '〔画像〕').trim().slice(0, readShut ? 60 : 200) }));
  } else {
    if (m.thought) bubble.append(h('details', { class: 'thought', open: openThoughts.has(m.id), ontoggle: (e) => { if (e.target.open) openThoughts.add(m.id); else openThoughts.delete(m.id); } }, h('summary', { text: '思考' }), h('div', { text: m.thought }),
      h('div', { class: 'thoughtbtns' },
        h('button', { text: m.thoughtJa ? '日本語訳を見る' : '日本語にする', onclick: () => translateThought(m) }),
        h('button', { text: 'コピー', onclick: () => navigator.clipboard.writeText(m.thought).then(() => toast('思考をコピーしました')) }))));
    bubble.append(m.deferred ? deferred.view(m) : h('div', { class: 'body' }, richText(m.text)));
    if (filesOf(m).length) bubble.append(h('div', { class: 'files' }, filesOf(m).map((f) => f.kind === 'image'
      ? h('img', { src: `data:${f.mime};base64,${f.data}`, alt: f.name })
      : h('span', { class: 'filechip' }, icon('clip'), f.name))));
    if (m.notice) bubble.append(h('div', { class: 'hint', text: `※ ${m.notice}` }));
    if (m.usage && showInfo) bubble.append(h('div', { class: 'meta usage', text: usageText(m.usage, m) }));
    if (m.loaded?.length) bubble.append(h('div', { class: 'hint' }, icon('book'), `詳細を読み込み: ${m.loaded.join('、')}`));
  }
  // 枝が複数あるときは、返事の上にも ◀ n/m ▶ を出す（切り替えても、この位置は動かない）
  const sibsTop = childrenOf(m.parentId);
  if (sibsTop.length > 1 && !(S.busy && m.id === S.chat.leafId)) {
    const i = sibsTop.indexOf(m);
    el.append(h('div', { class: 'sibnav' },
      h('button', { text: '◀', disabled: i === 0 || S.busy, 'aria-label': '前の枝', onclick: () => switchBranch(sibsTop[i - 1], m) }),
      h('span', { class: 'sib', text: `${i + 1} / ${sibsTop.length}` }),
      h('button', { text: '▶', disabled: i === sibsTop.length - 1 || S.busy, 'aria-label': '次の枝', onclick: () => switchBranch(sibsTop[i + 1], m) }),
      m.label && h('span', { class: 'brlabel', text: m.label })));
  }
  // 枝の分かれ目でないメッセージのメモは、吹き出しの上に小さく出す（押すと直せる）
  if (m.label && sibsTop.length < 2) el.append(h('button', { class: 'memotag', onclick: () => nameBranch(m) }, icon('pencil'), m.label));
  el.append(bubble);

  // 生成中もボタンの場所は残す（消すと上の中身が縮んで、読んでいる位置がずれるため）。書いている途中の返事だけは出さない
  if (!(S.busy && m.id === S.chat.leafId) && (ui.toolsMode !== 'tap' || m.id === S.chat.leafId || S.toolsFor === m.id)) {
    const sibs = childrenOf(m.parentId);
    const idx = sibs.indexOf(m);
    const style = ui.toolStyle === 'color' ? 'colored' : ui.toolStyle === 'plain' ? '' : 'themed';
    const tools = h('div', { class: `tools ${style} ${S.busy ? 'locked' : ''}` });
    if (sibs.length > 1) {
      tools.append(
        h('button', { text: '◀', disabled: idx === 0, 'aria-label': '前の枝', onclick: () => switchBranch(sibs[idx - 1], m) }),
        h('span', { class: 'sib', text: `${idx + 1} / ${sibs.length}` }),
        h('button', { text: '▶', disabled: idx === sibs.length - 1, 'aria-label': '次の枝', onclick: () => switchBranch(sibs[idx + 1], m) }),
        h('button', { class: `brname ${m.label ? 'has' : ''}`, 'aria-label': 'メモを書く', onclick: () => nameBranch(m) }, icon('pencil'), m.label || 'メモ'),
      );
    }
    tools.append(h('button', { class: 'sym c-fold', text: m.collapsed ? '▸' : '▾', 'aria-label': m.collapsed ? 'ひらく' : 'たたむ', onclick: fold }));
    // 返事がまだ無い（エラーで止まった）最後の発言には、返事をもらい直すボタンを出す
    if (m.role === 'user' && m.id === S.chat.leafId) tools.append(h('button', { class: 'c-go', text: '返事をもらう', onclick: () => generate(m.id) }));
    if (m.role === 'assistant' && m.id === S.chat.leafId) tools.append(h('button', { class: 'c-go', text: '続き', onclick: () => continueFrom(m) }));
    if (m.side) tools.append(h('button', { class: 'c-retry', text: 'やり直す', onclick: () => runInsert({ name: m.sideName, text: m.sideText || '', mode: 'side' }, m.parentId) }));
    else if (m.role === 'assistant') tools.append(h('button', { class: 'c-retry', text: '再生成', onclick: () => generate(m.parentId) }));
    if (!ui.compactTools || more) {
      tools.append(
        h('button', { class: 'c-edit', text: '編集', onclick: () => editMessage(m) }),
        h('button', { class: 'c-copy', text: 'コピー', onclick: () => navigator.clipboard.writeText(m.text).then(() => toast('コピーしました')) }),
        h('button', { class: 'c-del', text: '削除', onclick: () => removeMessage(m) }),
        ...(m.side ? [] : [h('button', { class: 'c-art', text: '絵にする', onclick: () => art.openArt({ mode: 'scene', msg: m }) })]),
        ...(m.role === 'assistant' ? [h('button', { class: 'c-snip', text: '抜き書き', onclick: () => snips.openPicker(m) })] : []),
        ...(sibs.length > 1 ? [] : [h('button', { class: 'c-memo', text: m.label ? 'メモを直す' : 'メモ', onclick: () => nameBranch(m) })]),
        h('span', { class: 'cnt', text: `${m.text.length.toLocaleString()} / ${S.totalChars.toLocaleString()}字` }),
      );
    }
    // よく使うボタン以外は「…」の中にしまう
    if (ui.compactTools) tools.append(h('button', { class: 'c-more', text: more ? '閉じる' : '…', 'aria-label': more ? '閉じる' : 'ほかの操作', onclick: () => { S.moreFor = more ? null : m.id; render(); } }));
    el.append(tools);
  }
  return el;
}

function render() {
  $('#chatTitle').textContent = S.chat.title || '新しいチャット';
  $('#modelChip span').textContent = modelLabel(activeConn()) + (activeConn()?.type === 'vertex' && activeConn().deferred ? '（遅延）' : '');
  // 接続先が複数あるときは、同じ名前のモデルを見分けられるよう接続先の名前も出す
  const several = S.settings.connections.length > 1 && activeConn();
  $('#connTag').hidden = !several;
  $('#connTag').textContent = several ? connShort(activeConn()) : '';
  $('#connTag').style.background = several ? connColor(activeConn()) : '';
  const heroNow = heroOf(S.chat);
  $('#heroChip span').textContent = kindOf(S.chat) === 'consult' ? '相談' : kindOf(S.chat) === 'plain' ? 'ふつう' : heroNow?.name || (kindOf(S.chat) === 'group' ? 'グループ' : '主人公なし');
  $('#heroChip img').hidden = !iconUrl(heroNow?.card);
  $('#heroChip svg').style.display = iconUrl(heroNow?.card) ? 'none' : '';
  if (iconUrl(heroNow?.card)) $('#heroChip img').src = iconUrl(heroNow.card);
  // 吹き出しに出す顔：相手役が1人だけならその人、自分側は主人公
  const cast = [...chatPeople(S.chat), ...guestsOf(S.chat).map((g) => g.card)];
  S.faces = { assistant: cast.length === 1 ? cast[0] : null, user: heroNow?.card || null };
  $('#btnImages').classList.toggle('off', !S.settings.showImages);
  $('#btnSend').textContent = S.busy ? '停止' : '送信';
  const waitingReply = !S.busy && S.msgs.get(S.chat.leafId)?.role === 'user';
  $('#input').placeholder = waitingReply ? '空のまま送信すると、返事をもう一度もらえます' : 'メッセージを入力';

  const box = $('#messages');
  const path = pathTo(S.chat.leafId);
  S.totalChars = path.reduce((n, m) => n + m.text.length, 0);
  const cut = summaryCut(S.chat, path);
  const hidden = Math.max(0, path.length - (S.showCount || PAGE));
  const parentChat = S.chat.parentChatId && S.chats.find((c) => c.id === S.chat.parentChatId);
  box.replaceChildren(...[
    parentChat && h('div', { class: 'threadbar' }, h('span', { text: `「${parentChat.title || '無題'}」についての相談です。本編には影響しません。` }),
      h('button', { text: '本編に戻る', onclick: () => openChat(parentChat) })),
    hidden > 0 && h('button', { class: 'wide older', text: `▲ 前のメッセージを表示（あと ${hidden} 件）`, onclick: () => {
      const before = box.scrollHeight;
      S.showCount = (S.showCount || PAGE) + PAGE;
      render();
      box.scrollTop += box.scrollHeight - before;
    } }),
    ...path.flatMap((m, i) => (i < hidden ? [] : [messageEl(m, i), i === cut - 1 && h('div', { class: 'cutline', text: 'ここまで要約済み（これより上はあらすじとして送られます）' })])),
  ].filter(Boolean));
  if (!path.length && !S.error) {
    const conn = activeConn();
    const ready = conn?.apiKey || conn?.type === 'dummy';
    const starts = chatChars(S.chat).filter((c) => c.greeting?.trim());
    box.append(h('div', { class: 'empty' },
      ready ? 'メッセージを入力して始めましょう' : 'まず右上の歯車のマークから「接続先」にAPIキーを入力してください',
      starts.map((c) => h('div', { class: 'btnrow center' }, h('button', { text: `「${c.name}」の始まり方で始める`, onclick: () => startWith(c) })))));
  }
  if (S.error) {
    const leaf = S.msgs.get(S.chat.leafId);
    box.append(h('div', { class: 'errbox' }, S.error,
      (S.retryLast || leaf?.role === 'user') && h('div', { class: 'btnrow' }, h('button', { text: 'もう一度試す', onclick: () => (S.retryLast ? S.retryLast() : generate(leaf.id)) }))));
  }
  updateBar();
}

function updateBar() {
  const box = $('#messages');
  const bar = $('#scrollbar');
  const on = S.settings.ui.scrollbar;
  box.classList.toggle('custombar', on);
  const range = box.scrollHeight - box.clientHeight;
  bar.hidden = !on || range < 40;
  if (bar.hidden) return;
  const r = box.getBoundingClientRect();
  bar.style.top = `${r.top}px`;
  bar.style.height = `${r.height}px`;
  const thumb = Math.max(44, (r.height * box.clientHeight) / box.scrollHeight);
  bar.firstElementChild.style.height = `${thumb}px`;
  bar.firstElementChild.style.top = `${(box.scrollTop / range) * (r.height - thumb)}px`;
}

function dragBar(e) {
  const box = $('#messages');
  const r = box.getBoundingClientRect();
  const thumb = $('#scrollbar').firstElementChild.offsetHeight;
  if (r.height <= thumb) return;
  const ratio = Math.min(1, Math.max(0, (e.clientY - r.top - thumb / 2) / (r.height - thumb)));
  box.scrollTop = ratio * (box.scrollHeight - box.clientHeight);
}

let bgUrl = '';
async function applyBg() {
  const box = $('#messages');
  const global = await db.kvGet('bg');
  const own = S.chat ? chatChars(S.chat).find((c) => c.bg)?.bg : null;
  const blob = own || global;
  if (bgUrl) URL.revokeObjectURL(bgUrl);
  bgUrl = blob ? URL.createObjectURL(blob) : '';
  box.classList.toggle('hasbg', !!blob);
  box.style.setProperty('--bgimg', blob ? `url("${bgUrl}")` : 'none');
  return !!global;
}

async function shrinkImage(file, max = 1600) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = h('canvas', { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();   // iPhone のメモリを早めに返す
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
}

async function setBg(file) {
  try {
    await db.kvSet('bg', await shrinkImage(file));
    await applyBg();
    renderSettings();
  } catch (e) {
    alert(`この画像は読み込めませんでした。\n${e.message}`);
  }
}

// 枝分かれの全体図。一本道の区間を1行にまとめ、分岐するたびに一段下げて表示する。
// 枝の名前（自分で付ける一行メモ）。枝の最初のメッセージに付け、ツリーと ◀ ▶ の横に出す。
async function nameBranch(m, after) {
  const name = prompt('このメッセージのメモ（一行）\n例: 怒るルート、告白、ここから夜の場面\nツリーにも出ます。空にすると消えます。', m.label || '');
  if (name == null) return;
  const v = name.trim().slice(0, 40);
  if (v) m.label = v; else delete m.label;
  await db.put('messages', m);
  render();
  after?.();
}

// 分岐ツリー：会話の流れの順に「分かれ目」ごとに区切って、版を並べる。
// 左に会話の何番目か（#n）と日付の区切りを出し、版ごとに版番号・モデル・文字数・最後の一文・メモを出す。
// 今見ている枝は開いたまま、ほかの枝の先は「▸ この先 n件」とたたんでおく。上の切り替えで「メモだけ」の一覧にもできる。
function openTree(mode = S.treeMode || 'branches', opened = S.treeChat === S.chat.id && S.treeOpened ? S.treeOpened : new Set()) {
  S.treeMode = mode;
  if (S.treeChat !== S.chat.id) S.treePeek = new Set();
  S.treeChat = S.chat.id;   // 開いた「この版の続き」と見ていた位置は、同じチャットで開き直したときに戻す
  S.treeOpened = opened;
  const peek = (S.treePeek ||= new Set());   // その場でのぞいている版
  $('#sheetTitle').textContent = '分岐ツリー';
  const path = pathTo(S.chat.leafId);
  const onPath = new Set(path.map((m) => m.id));
  const nth = new Map();   // 会話の何番目か（根から数える）
  const posOf = (m) => {
    if (nth.has(m.id)) return nth.get(m.id);
    const p = m.parentId && S.msgs.get(m.parentId);
    const n = p ? posOf(p) + 1 : 1;
    nth.set(m.id, n);
    return n;
  };
  const size = (id) => { let n = 1; for (const k of childrenOf(id)) n += size(k.id); return n; };
  const forks = (id) => { let n = 0; for (const k of childrenOf(id)) { const kids = childrenOf(k.id); n += (kids.length > 1 ? 1 : 0) + forks(k.id); } return n; };
  const dayLabel = (t) => {
    const d = new Date(t); const today = new Date(); const y = new Date(Date.now() - 864e5);
    const same = (a, b2) => a.toDateString() === b2.toDateString();
    const md = d.toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' });
    return same(d, today) ? `${md}（今日）` : same(d, y) ? `${md}（昨日）` : md;
  };
  const textOf = (m) => expandImages(m.text).replace(IMG_URL, '〔画像〕').replace(/\s+/g, ' ').trim();
  // 一文を選ぶ。マークダウンの記号（** や行頭の * 、[ ] など）を外し、文字が4つ以上ある文だけを候補にする
  const clean = (t) => t.replace(/\*\*|__|`+|#+\s/g, '').replace(/(^|\s)[*・-]\s+/g, '$1').replace(/[[\]]/g, '').replace(/。[!！?？]+$/, '。').trim();
  const meaningful = (t) => (t.match(/[A-Za-z0-9\u3040-\u30FF\u3400-\u9FFF]/g) || []).length >= 4;
  const sentsOf = (m) => sentences(expandImages(m.text).replace(IMG_URL, '〔画像〕')).map(clean).filter(meaningful);   // 改行でも区切る
  const cut = (t) => (t.length > 60 ? `${t.slice(0, 60)}…` : t);
  // 返事は最後の一文。自分の発言は書き出し。ただし、同じところで分かれた版どうしで書き出しがまったく同じなら、違い始める文から出す
  const lineOf = (m, all) => {
    const list = sentsOf(m);
    if (!list.length) return textOf(m) ? cut(clean(textOf(m))) : '（添付のみ）';
    if (m.role !== 'user') return `→ ${cut(list[list.length - 1])}`;
    const others = all.filter((k) => k !== m && k.role === 'user').map(sentsOf);
    let skip = 0;
    while (others.length && skip < list.length - 1 && others.every((o) => o[skip] === list[skip])) skip++;
    return `${skip ? '…' : ''}${cut(list[skip])}`;
  };
  const go = (m) => {
    S.treeScroll = $('#sheetBody').scrollTop;
    if (!onPath.has(m.id)) S.chat.leafId = deepest(m.id);
    const p = pathTo(S.chat.leafId);
    S.showCount = Math.max(S.showCount || PAGE, p.length - p.findIndex((k) => k.id === m.id) + 2);
    S.error = '';
    closePanels();
    saveChat();
    $(`#messages [data-id="${m.id}"]`)?.scrollIntoView({ block: 'start' });
  };
  const again = () => openTree(mode, opened);
  const keepSheet = (fn) => { const y = $('#sheetBody').scrollTop; fn(); $('#sheetBody').scrollTop = y; };
  const conns = S.settings.connections;

  let lastDay = '';
  const dayRow = (t) => {
    const d = dayLabel(t);
    if (d === lastDay) return null;
    lastDay = d;
    return h('div', { class: 'treeday', text: d });
  };

  // 版の行
  // のぞき見：返事は後半（最後の数百字）、自分の発言は頭から。ツリーから出ずに見比べられる
  const peekText = (m) => {
    const t = expandImages(m.text).replace(IMG_URL, '〔画像〕').trim();
    if (t.length <= 420) return t;
    return m.role === 'user' ? `${t.slice(0, 420)}…` : `…${t.slice(-420)}`;
  };
  const versionRow = (m, i, all, level) => {
    const here = onPath.has(m.id);
    const conn = m.connId && conns.find((c) => c.id === m.connId);
    const more = !here && childrenOf(m.id).length ? size(m.id) - 1 : 0;
    const open = opened.has(m.id);
    const peeking = peek.has(m.id);
    const indent = level ? `margin-left:${Math.min(level, 4) * 12}px` : '';
    return [
      h('div', { class: `treever ${here ? 'on' : ''} ${peeking ? 'peeking' : ''}`, style: indent },
        h('button', { class: 'plain', 'aria-expanded': String(peeking), onclick: () => { if (peeking) peek.delete(m.id); else peek.add(m.id); keepSheet(again); } },
          h('div', { class: 'vhead' },
            h('span', { class: 'vno', text: `${here ? '✔ ' : ''}${i + 1}/${all.length}` }),
            conn && conns.length > 1 && connBadge(conn),
            h('span', { class: 'vlen', text: `${m.role === 'user' ? '自分・' : ''}${m.text.length.toLocaleString()}字` }),
            m.label && h('span', { class: 'vmemo', text: m.label })),
          h('div', { class: 'vline', text: lineOf(m, all) })),
        h('button', { class: 'iconbtn', 'aria-label': 'メモを書く', onclick: () => nameBranch(m, again) }, icon('pencil')),
        h('button', { class: 'iconbtn', 'aria-label': 'この版を削除', onclick: async () => { await removeMessage(m); if (!$('#sheet').hidden) again(); } }, icon('trash'))),
      peeking && h('div', { class: 'treepeek', style: indent },
        h('div', { class: 'ptext', text: peekText(m) || '（添付のみ）' }),
        h('div', { class: 'btnrow' },
          h('button', { class: here ? '' : 'primary', text: here ? '今読んでいる版。この場所へ飛ぶ' : 'この版で読む（切り替える）', onclick: () => go(m) }),
          h('button', { text: '閉じる', onclick: () => { peek.delete(m.id); keepSheet(again); } }))),
      more > 0 && h('button', { class: 'treemore', style: `margin-left:${Math.min(level, 4) * 12 + 14}px`, text: `${open ? '▾' : '▸'} この版の続き ${more}件${forks(m.id) ? `（うち分かれ目 ${forks(m.id)}か所）` : ''}`, onclick: () => { if (open) opened.delete(m.id); else opened.add(m.id); keepSheet(again); } }),
      open && !here && walk(m, level + 1),
    ];
  };

  // start から下へたどり、分かれ目とメモの行を作る。今の枝の上では、今見ている版を、ほかでは最初の版をたどる
  function walk(start, level) {
    const out = [];
    let cur = start;
    for (;;) {
      const kids = childrenOf(cur.id);
      if (!kids.length) break;
      if (kids.length > 1) {
        out.push(dayRow(Math.min(...kids.map((k) => k.createdAt))),
          h('div', { class: 'treefork', style: level ? `margin-left:${Math.min(level, 4) * 12}px` : '' }, h('b', { text: `#${posOf(kids[0])}` }), `　ここで ${kids.length} つに分かれる`),
          ...kids.flatMap((k, i) => versionRow(k, i, kids, level)));
        cur = kids.find((k) => onPath.has(k.id)) || kids[0];
        if (!onPath.has(cur.id) && level === 0) break;
        if (!onPath.has(cur.id)) break;   // 開いた枝の中では、次の分かれ目は「この先」を開いたときに出す
        continue;
      }
      cur = kids[0];
      if (cur.label) out.push(dayRow(cur.createdAt), memoRow(cur, level));
    }
    return out;
  }

  const memoRow = (m, level = 0) => h('div', { class: `treememo ${onPath.has(m.id) ? 'on' : ''}`, style: level ? `margin-left:${Math.min(level, 4) * 12}px` : '' },
    h('button', { class: 'plain', onclick: () => go(m) },
      h('div', { class: 'vhead' }, h('b', { text: `#${posOf(m)}` }), h('span', { class: 'vmemo', text: m.label })),
      h('div', { class: 'vline', text: cut(clean(textOf(m))) || '（添付のみ）' })),
    h('button', { class: 'iconbtn', 'aria-label': 'メモを書く', onclick: () => nameBranch(m, again) }, icon('pencil')));

  let body = [];
  if (mode === 'memos') {
    const list = [...S.msgs.values()].filter((m) => m.label).sort((a, b) => posOf(a) - posOf(b) || a.createdAt - b.createdAt);
    body = list.flatMap((m) => [dayRow(m.createdAt), memoRow(m)]);
    if (!list.length) body = [h('p', { class: 'hint', text: 'メモはまだありません。返事の下の「メモ」から書けます。' })];
  } else {
    const roots = childrenOf(null);
    if (roots.length > 1) {
      body.push(dayRow(roots[0].createdAt), h('div', { class: 'treefork' }, h('b', { text: '#1' }), `　ここで ${roots.length} つに分かれる`), ...roots.flatMap((k, i) => versionRow(k, i, roots, 0)));
      const r = roots.find((k) => onPath.has(k.id));
      if (r) body.push(...walk(r, 0));
    } else if (roots[0]) {
      if (roots[0].label) body.push(dayRow(roots[0].createdAt), memoRow(roots[0]));
      body.push(...walk(roots[0], 0));
    }
  }
  const leaves = [...S.msgs.values()].filter((m) => !childrenOf(m.id).length).length;
  $('#sheetBody').replaceChildren(...[
    h('div', { class: 'kindseg' },
      h('button', { class: mode === 'branches' ? 'on' : '', text: '分かれ目', onclick: () => openTree('branches', opened) }),
      h('button', { class: mode === 'memos' ? 'on' : '', text: 'メモだけ', onclick: () => openTree('memos', opened) })),
    h('p', { class: 'hint', text: S.msgs.size ? `全部で ${S.msgs.size} 件、枝の先は ${leaves} 本。#は会話の何番目か。版を押すと、その場で中身をのぞけます（切り替えるのは「この版で読む」）。` : 'まだメッセージがありません。' }),
    ...body,
    mode === 'branches' && S.msgs.size && !body.some((x) => x?.classList?.contains('treefork')) && h('p', { class: 'hint', text: 'まだ分かれ目はありません（再生成や編集で版が増えると、ここに並びます）。' }),
  ].flat(Infinity).filter(Boolean));
  show('#sheet');
  if (S.treeScroll) { $('#sheetBody').scrollTop = S.treeScroll; S.treeScroll = 0; }   // 版に飛んだあと開き直したら、同じ位置から
}

const SUMMARY_PROMPT = `あなたは物語の記録係です。渡される小説・ロールプレイの本文を、続きを書くための「あらすじ」にまとめてください。

- 出来事を起きた順に書く。
- 登場人物それぞれの今の状態、気持ち、関係の変化を書く。
- 今いる場所と時間、まだ解決していないこと、約束や伏線を書く。
- 途中で決まった設定や呼び名があれば書く。
- 「これまでのあらすじ」が渡されたら、その内容を残したまま、続きの本文の分を足して1つにまとめ直す。
- 内容を和らげたり、評価や感想を加えたりしない。
- 2000字以内。あらすじの本文だけを出力する。`;

// 思考の日本語訳。押したときだけ、要約・翻訳用のモデルで訳して、横の画面に出す。訳は保存して、次からは無料で見られる。
const TRANSLATE_PROMPT = 'あなたは翻訳者です。渡される文章は、AIが返事を書く前に考えた内容のメモです。自然な日本語に翻訳してください。見出しや箇条書きの形はそのまま残し、内容を省いたり、付け足したり、和らげたりしないでください。訳文だけを出力してください。';

async function translateThought(m) {
  $('#sheetTitle').textContent = '思考の日本語訳';
  const out = h('div', { class: 'translated' });
  const copyBtn = h('button', { text: '訳をコピー', disabled: !m.thoughtJa, onclick: () => navigator.clipboard.writeText(out.textContent).then(() => toast('訳をコピーしました')) });
  const conn = summaryConn();
  $('#sheetBody').replaceChildren(
    h('p', { class: 'hint', text: m.thoughtJa ? '前に訳したものです。' : `「${modelLabel(conn)}」で訳しています。モデルは、チャット名 →「あらすじ（要約）」の「要約・翻訳に使うモデル」で変えられます。` }),
    out,
    h('div', { class: 'btnrow' }, copyBtn,
      h('button', { text: '原文をコピー', onclick: () => navigator.clipboard.writeText(m.thought).then(() => toast('原文をコピーしました')) }),
      m.thoughtJa && h('button', { text: '訳し直す', onclick: async () => { delete m.thoughtJa; await db.put('messages', m); render(); translateThought(m); } })),
  );
  show('#sheet');
  if (m.thoughtJa) { out.textContent = m.thoughtJa; return; }
  out.textContent = '訳しています…';
  let text = '';
  try {
    for await (const ev of streamChat(conn, { purpose: '翻訳', system: TRANSLATE_PROMPT, messages: [{ role: 'user', text: m.thought }] })) {
      if (ev.text) { text += ev.text; out.textContent = text; }
    }
    if (!text.trim()) throw new Error('訳が空でした。');
    m.thoughtJa = text.trim();
    await db.put('messages', m);
    copyBtn.disabled = false;
    if (S.chat?.id === m.chatId) render();
  } catch (e) {
    out.textContent = `訳せませんでした。\n${e.message}`;
  }
}

// ---------- キャラの変化を記録する ----------
// このチャットで変わったこと・深まったことを、AIに箇条書きの下書きにしてもらい、カードに書き足す。
const GROWTH_PROMPT = `あなたは物語の記録係です。渡される「キャラクターのカード」と「物語の本文」を読み、この物語を通じてそのキャラクターに起きた変化や、新しく分かったことを書き出してください。

- 書くのは、カードにまだ書かれていないことだけ。カードにすでにあることは書かない。
- 次の観点から、本文で実際に起きたことだけを拾う。推測で足さない。
  ・性格や考え方の変化（以前はこうだったが、今はこうなった）
  ・主人公との関係の変化（呼び方、距離、信頼、感情）
  ・明らかになった過去・秘密・弱さ・好み
  ・口調、癖、習慣の変化
  ・ほかの人物との関係の変化
  ・決まったこと、約束、まだ解決していないこと
- 箇条書きで、1項目1〜2文。全体で600字以内。
- このキャラクターを別の話に登場させるときに役立つ書き方にする（「〜するようになった」「〜を知っている」など）。
- 内容を和らげたり、評価や感想を加えたりしない。前置きや見出しは書かず、箇条書きだけを出力する。`;

function openGrowth() {
  $('#sheetTitle').textContent = 'キャラの変化を記録する';
  const chat = S.chat;
  const hero = heroOf(chat)?.card;
  const cast = [...chatPeople(chat), hero].filter(Boolean);
  $('#sheetBody').replaceChildren(...[
    h('p', { class: 'hint', text: 'このチャットで変わったこと・深まったことを、AIに下書きしてもらいます。ふつうは「この話に記録」します。この話の中だけで使われ、カードはそのままなので、別の話を新しく始めたときに混ざりません。\nグループ会話で「この話の後の○○」として呼ぶと、ここに記録した変化が一緒に読み込まれます。\n本筋として正式に採用したい変化だけ、カードに書き足してください。' }),
    ...cast.map((c) => h('div', { class: 'row' }, h('button', { class: 'plain withic', onclick: () => draftGrowth(c) }, avatar(c, 'av sm') || icon('user'),
      h('span', { text: `${c.name || '（名前なし）'}${c.id === chat.heroId ? '（主人公）' : ''}` }), notesOf(chat, c.id) && h('small', { class: 'tag', text: '記録あり' })))),
    !cast.length && h('p', { class: 'hint', text: 'このチャットには、カードの登場人物も主人公もいません。右上の「この話の設定」で選んでください。' }),
  ].filter(Boolean));
  show('#sheet');
}

// この話での変化を、そのまま書き直す
function editNotes(chat, c, after) {
  openEditor({
    title: `${c.name || '（名前なし）'}：この話での変化`,
    value: chat.charNotes?.[c.id] || '',
    done: { label: '保存', fn: async (v) => {
      chat.charNotes ||= {};
      if (v.trim()) chat.charNotes[c.id] = v.trim(); else delete chat.charNotes[c.id];
      if (S.chats.includes(chat)) await db.put('chats', chat);
      after?.();
    } },
  });
}

async function draftGrowth(c, chat = S.chat) {
  const path = chat === S.chat ? pathTo(chat.leafId).filter((m) => !m.side) : storyPath(chat, await db.messagesOf(chat.id));
  if (!path.length) { alert('まだ会話がありません。'); return; }
  const story = storyText(chat, path, { useSummary: true });
  const card = [`名前：${c.name}`, c.core && `【設定】\n${c.core}`, c.detail && `【詳細】\n${c.detail}`, c.growth && `【これまでの変化】\n${c.growth}`, notesOf(chat, c.id) && `【この話での変化（記録済み）】\n${notesOf(chat, c.id)}`].filter(Boolean).join('\n\n');
  $('#sheetTitle').textContent = `${c.name} の変化`;
  const out = h('div', { class: 'translated', text: 'まとめています…（会話が長いと1分ほどかかります）' });
  $('#sheetBody').replaceChildren(h('p', { class: 'hint', text: `「${modelLabel(summaryConn())}」で読んでいます（要約・翻訳に使うモデル）。` }), out);
  show('#sheet');
  let text = '';
  try {
    for await (const ev of streamChat(summaryConn(), { purpose: '変化の記録', system: GROWTH_PROMPT, messages: [{ role: 'user', text: `# キャラクターのカード\n${card}\n\n# 物語の本文\n${story}` }] })) {
      if (ev.text) { text += ev.text; out.textContent = text; }
      if (ev.notice && !text) throw new Error(ev.notice);
    }
    if (!text.trim()) throw new Error('返事が空でした。');
  } catch (e) {
    out.textContent = `まとめられませんでした。\n${e.message}`;
    return;
  }
  const day = new Date().toLocaleDateString('ja-JP');
  const head = `【${chat.title || '無題のチャット'}・${day}】`;
  const draft = text.trim();
  openEditor({
    title: `${c.name} の変化（下書き）`,
    value: draft,
    done: { label: 'この話に記録', fn: async (v) => {
      if (!v.trim()) return;
      chat.charNotes ||= {};
      chat.charNotes[c.id] = [chat.charNotes[c.id]?.trim(), `【${day}】\n${v.trim()}`].filter(Boolean).join('\n\n');
      if (S.chats.includes(chat)) await db.put('chats', chat);
      closePanels();
      toast(`「${c.name}」の変化を、この話に記録しました`);
    } },
    extra: [
      { label: 'カードに書き足す（どの話でも使う）', fn: async (v) => {
        if (!v.trim()) return;
        c.growth = [c.growth?.trim(), `${head}\n${v.trim()}`].filter(Boolean).join('\n\n');
        await db.put('chars', c);
        closePanels();
        toast(`「${c.name}」のカードに書き足しました`);
      } },
      { label: '別のカードとして保存', fn: async (v) => {
        if (!v.trim()) return;
        const copy = { ...c, id: uid(), name: `${c.name}（${(chat.title || 'この話').slice(0, 12)}の後）`, growth: [c.growth?.trim(), `${head}\n${v.trim()}`].filter(Boolean).join('\n\n'), createdAt: Date.now() };
        S.chars.push(copy);
        await db.put('chars', copy);
        closePanels();
        toast(`「${copy.name}」として保存しました`);
      } },
    ],
  });
}

// ---------- 本文を集める（共通） ----------
// 保存されたメッセージから、今見ている枝の本文（番外・削除済みを除く）をたどる
function storyPath(chat, msgs) {
  const byId = new Map(msgs.filter((m) => !m.deletedAt).map((m) => [m.id, m]));
  const path = [];
  for (let id = chat.leafId; id && byId.has(id); id = byId.get(id).parentId) path.unshift(byId.get(id));
  return path.filter((m) => !m.side);
}
// 話し手の名前つきの本文。useSummary なら、要約済みの部分はあらすじに置き換える。
function storyText(chat, path, { useSummary = false, assistant = '語り・相手役' } = {}) {
  const hero = heroOf(normalizeChat(chat))?.name || { consult: '作者', plain: 'ユーザー' }[kindOf(chat)] || '主人公';
  const cut = useSummary ? summaryCut(chat, [...path, {}]) : 0;   // 最後のメッセージまで要約済みでも、あらすじを使う
  return [
    cut && `# これまでのあらすじ\n${chat.summary.text}`,
    path.slice(cut).filter((m) => m.text || filesOf(m).length).map((m) => `【${m.role === 'user' ? hero : assistant}】\n${apiMessage(m).text}`).join('\n\n'),
  ].filter(Boolean).join('\n\n');
}

// ---------- ほかの話を読ませる ----------
// 別のチャットの本文（番外は除く）か、そのあらすじを、このチャットの資料としてAIに渡す。話ごとに選べる。
const storyOf = (chat, msgs) => storyText(chat, storyPath(chat, msgs), { assistant: '本文' });

// このチャットが読む話：手で選んだ話と、別の話から呼んだ人物の「元の話のあらすじ」
function refsFor(chat) {
  const out = (chat.refs || []).filter((r) => r.chatId !== chat.id);
  for (const g of chat.guests || []) {
    if (g.story && g.from && g.from !== chat.id && !out.some((r) => r.chatId === g.from)) out.push({ chatId: g.from, mode: 'summary', auto: true });
  }
  return out;
}

async function loadRefs(chat) {
  const out = [];
  for (const r of refsFor(chat)) {
    const other = S.chats.find((c) => c.id === r.chatId && c.id !== chat.id);
    if (!other) continue;
    const story = storyOf(other, await db.messagesOf(other.id));
    if (!story) continue;
    let body = story;
    if (r.mode !== 'full') {
      if (other.refSummary?.leafId !== other.leafId || !other.refSummary?.text) {
        toast(`「${other.title || '無題'}」のあらすじを作っています…`);
        let text = '';
        for await (const ev of streamChat(summaryConn(), { purpose: 'ほかの話の要約', system: SUMMARY_PROMPT, messages: [{ role: 'user', text: `# 続きの本文\n${story}` }] })) {
          if (ev.text) text += ev.text;
          if (ev.notice && !text) throw new Error(ev.notice);
        }
        if (!text.trim()) throw new Error(`「${other.title || '無題'}」のあらすじが空でした。`);
        other.refSummary = { text: text.trim(), leafId: other.leafId, at: Date.now() };
        await db.put('chats', other);
      }
      body = other.refSummary.text;
    }
    out.push(`## ${other.title || '無題の話'}（${r.mode === 'full' ? '本文' : 'あらすじ'}）\n${body}`);
  }
  return out.join('\n\n');
}

async function openRefs() {
  $('#sheetTitle').textContent = 'ほかの話を読ませる';
  const chat = S.chat;
  const refs = (chat.refs ||= []);
  const others = S.chats.filter((c) => c.id !== chat.id).sort((a, b) => b.updatedAt - a.updatedAt);
  const sizes = new Map(await Promise.all(others.map(async (c) => [c.id, storyOf(c, await db.messagesOf(c.id)).length])));
  const saveRefs = async () => { if (S.chats.includes(chat)) await db.put('chats', chat); };
  const total = () => refs.reduce((n, r) => n + (r.mode === 'full' ? sizes.get(r.chatId) || 0 : 2000), 0);
  const draw = () => {
    $('#sheetBody').replaceChildren(...[
      h('p', { class: 'hint', text: '選んだ話を、このチャットの資料としてAIに毎回渡します。短い話は「本文まるごと」、長い話は「あらすじ」がおすすめです。あらすじは、初めて使うときに「要約・翻訳に使うモデル」で作り、話が進むまでは作り直しません。番外は含めません。' }),
      h('p', { class: 'hint', text: `今の目安：毎回およそ ${total().toLocaleString()} 字ぶん増えます。` }),
      ...others.map((c) => {
        const r = refs.find((x) => x.chatId === c.id);
        const size = sizes.get(c.id) || 0;
        return h('div', { class: `refrow ${r ? 'on' : ''}` },
          h('button', { class: 'plain withic', onclick: async () => {
            if (r) refs.splice(refs.indexOf(r), 1); else refs.push({ chatId: c.id, mode: size > 20000 ? 'summary' : 'full' });
            await saveRefs(); draw();
          } }, icon(r ? 'boxOn' : 'boxOff'), h('span', { class: 't', text: c.title || '（無題）' }), h('small', { text: `${size.toLocaleString()}字` })),
          r && h('div', { class: 'modes' }, [['full', '本文まるごと'], ['summary', `あらすじ${c.refSummary?.leafId === c.leafId ? '（作成済み）' : ''}`]].map(([mode, label]) =>
            h('button', { class: r.mode === mode ? 'on' : '', text: label, onclick: async () => { r.mode = mode; await saveRefs(); draw(); } }))));
      }),
      !others.length && h('p', { class: 'hint', text: 'ほかのチャットがありません。' }),
      h('div', { class: 'btnrow' }, h('button', { class: 'primary', text: '閉じる', onclick: () => { closePanels(); } })),
    ].filter(Boolean));
  };
  draw();
  show('#sheet');
}

function summaryConn() {
  const cfg = S.settings.summary;
  const base = S.settings.connections.find((c) => c.id === cfg.connId) || activeConn();
  return base && { ...base, model: (cfg.connId && cfg.model) || base.model, tailUser: '', tailModel: '' };
}

async function summarize(manual) {
  if (S.summarizing) return;
  const chat = S.chat;
  const path = pathTo(chat.leafId);
  const keep = Math.max(2, Number(S.settings.summary.keep) || 10);
  const done = chat.summary ? path.findIndex((m) => m.id === chat.summary.uptoId) + 1 : 0;
  let end = path.length - keep;
  while (end > done && path[end - 1].side) end--;
  if (end - done < 2) {
    if (manual) alert(`まだ要約するほど長くありません。\n直近 ${keep} 件はそのまま残し、それより前を要約します。`);
    return;
  }
  const body = path.slice(done, end).filter((m) => !m.side).map((m) => `${m.role === 'user' ? '【ユーザー】' : '【AI】'}\n${apiMessage(m).text}`).join('\n\n');
  const input = `${done ? `# これまでのあらすじ\n${chat.summary.text}\n\n` : ''}# 続きの本文\n${body}`;
  S.summarizing = true;
  if (!manual) toast('古い部分を要約しています…');
  try {
    let out = '';
    for await (const ev of streamChat(summaryConn(), { purpose: manual ? '要約' : '自動要約', system: SUMMARY_PROMPT, messages: [{ role: 'user', text: input }] })) {
      if (ev.text) out += ev.text;
      if (ev.notice && !out) throw new Error(ev.notice);
    }
    if (!out.trim()) throw new Error('要約の返事が空でした。');
    chat.summary = { text: out.trim(), uptoId: path[end - 1].id, createdAt: Date.now() };
    chat.summaryOn = true;
    await db.put('chats', chat);
    toast(`${end} 件目までを要約しました`);
    if (S.chat === chat && !S.busy) { if ($('#sheet').hidden) render(); else openSummary(); }
  } catch (e) {
    if (manual) alert(`要約できませんでした。\n${e.message}`); else toast('要約に失敗しました（チャットはそのまま続けられます）');
  }
  S.summarizing = false;
}

function openSummary() {
  $('#sheetTitle').textContent = 'あらすじ（要約）';
  const chat = S.chat;
  const cfg = S.settings.summary;
  const path = pathTo(chat.leafId);
  const done = chat.summary ? path.findIndex((m) => m.id === chat.summary.uptoId) + 1 : 0;
  const saveChatOnly = () => (S.chats.includes(chat) ? db.put('chats', chat) : null);
  const ta = h('textarea', { class: 'big', value: chat.summary?.text || '', placeholder: 'まだ要約はありません。' });
  tapToEdit(ta, (v) => { if (chat.summary) { chat.summary.text = v; saveChatOnly(); } });
  const models = { '': '本文と同じモデルを使う' };
  for (const c of S.settings.connections) for (const name of c.type === 'dummy' ? ['ダミーAI'] : c.models) models[`${c.id}|${name}`] = `${c.name} / ${name}`;
  const pick = h('select', {}, Object.entries(models).map(([value, text]) => h('option', { value, text })));
  pick.value = cfg.connId ? `${cfg.connId}|${cfg.model}` : '';
  if (pick.selectedIndex < 0) pick.value = '';
  pick.addEventListener('change', () => { [cfg.connId, cfg.model] = pick.value ? pick.value.split('|') : ['', '']; saveSettings(); });
  const runBtn = h('button', { class: 'primary', text: '今すぐ要約する', onclick: async () => { runBtn.disabled = true; runBtn.textContent = '要約中…'; await summarize(true); if (!$('#sheet').hidden) openSummary(); } });
  $('#sheetBody').replaceChildren(
    h('p', { class: 'hint', text: '会話が長くなったら、古い部分をあらすじに置き換えてAIに送ります。料金が減り、序盤の内容も忘れにくくなります。画面の会話は消えません。' }),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: chat.summaryOn !== false, onchange: (e) => { chat.summaryOn = e.target.checked; saveChatOnly(); } }), 'このチャットで要約を使う'),
    h('div', { class: 'hint', text: done ? `${path.length} 件のうち ${done} 件目までを要約済みです。下の文章は書き直せます。` : chat.summary ? '今見ている枝には、この要約は当てはまりません（別の枝で作った要約です）。' : '' }),
    ta,
    h('div', { class: 'btnrow' }, runBtn,
      chat.summary && h('button', { class: 'danger', text: '要約を消す', onclick: async () => { if (!confirm('要約を消して、全文を送る状態に戻しますか？')) return; delete chat.summary; await saveChatOnly(); openSummary(); } })),
    h('div', { class: 'card', style: 'margin-top:14px' },
      h('strong', { text: '要約の設定（全チャット共通）' }),
      field('要約・翻訳に使うモデル', pick, '思考の日本語訳にも使います。安いモデルで十分です。'),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!cfg.auto, onchange: (e) => { cfg.auto = e.target.checked; saveSettings(); } }), '長くなったら自動で要約する'),
      field('要約していないメッセージがこの件数を超えたら要約', bound(cfg, 'threshold', saveSettings, { type: 'number', min: '6', inputMode: 'numeric' })),
      field('直近この件数は要約せずそのまま送る', bound(cfg, 'keep', saveSettings, { type: 'number', min: '2', inputMode: 'numeric' }))),
  );
  show('#sheet');
}

function saveText(list) {
  const name = `${(S.chat.title || 'チャット').replace(/[\\/:*?"<>|\n]/g, '_')}.txt`;
  closePanels();
  return saveFile(new File([list.map((m) => m.text).join('\n\n')], name, { type: 'text/plain' }));
}

// AIに読ませる形のテキスト（Geminiのノートブックなどに入れる資料用）。今の枝の全部、番外なし、話し手の名前つき、設定を先頭に。
function saveForAI() {
  const chat = S.chat;
  const path = pathTo(chat.leafId).filter((m) => !m.side);
  const { system } = buildSystem(chat, '', '', '', { forExport: true });
  const hero = heroOf(chat);
  const text = [
    `# ${chat.title || '無題の話'}`,
    `この文書は、ロールプレイ形式で書いた物語の記録です。前半の「設定」に世界や登場人物の設定、後半の「本文」に物語そのものがあります。本文の【】は話し手です。${hero ? `【${hero.name}】は作者が演じる主人公、` : ''}【語り・相手役】はAIが書いた地の文と相手役の台詞です。`,
    system && `======== 設定 ========\n\n${system}`,
    `======== 本文 ========\n\n${storyText(chat, path)}`,
  ].filter(Boolean).join('\n\n');
  closePanels();
  return saveFile(new File([text], `${(chat.title || 'チャット').replace(/[\\/:*?"<>|\n]/g, '_')}（AI用）.txt`, { type: 'text/plain' }));
}

// ---------- この話について相談する ----------
// 本編のチャットに紐づいた相談用のチャット。本編を資料として読み、本編の履歴には何も書き込まない。
const threadsOf = (chat) => S.chats.filter((c) => c.parentChatId === chat.id).sort((a, b) => b.updatedAt - a.updatedAt);

function openThreads() {
  const parent = S.chat;
  const list = threadsOf(parent);
  $('#sheetTitle').textContent = 'この話について相談する';
  $('#sheetBody').replaceChildren(...[
    h('p', { class: 'hint', text: 'この話を読んだAIに、作者として相談できます（キャラがどう変わってきたか、この先どうするか、など）。相談は別のスレッドに残り、本編には何も書き込みません。本編のカードと、この話で記録した変化も一緒に読ませます。' }),
    ...list.map((c) => h('div', { class: 'row' }, h('button', { class: 'plain withic', onclick: async () => { await openChat(c); closePanels(); } }, icon('book'),
      h('span', { text: c.title || '（無題）' }), h('small', { class: 'tag', text: stamp(c.updatedAt) })))),
    h('div', { class: 'btnrow' }, h('button', { class: 'primary', text: '新しく相談する', onclick: () => newThread(parent) })),
  ]);
  show('#sheet');
}

async function newThread(parent) {
  const size = storyOf(parent, await db.messagesOf(parent.id)).length;
  const hero = heroOf(parent);
  const persons = [...chatPeople(parent), hero?.card].filter(Boolean);
  const chat = {
    id: uid(), kind: 'consult', parentChatId: parent.id, title: `相談：${parent.title || '無題'}`, promptId: null, heroId: null,
    charIds: chatChars(parent).filter((c) => !isPerson(c)).map((c) => c.id),
    guests: [
      ...persons.map((c) => ({ id: uid(), cardId: c.id, from: parent.id, label: c.name, story: false })),
      ...guestsOf(parent).map((g) => ({ id: uid(), cardId: g.cardId, from: g.from, label: g.name, story: false })),
    ],
    refs: size ? [{ chatId: parent.id, mode: size > 60000 ? 'summary' : 'full' }] : [],
    note: parent.heroId === 'custom' && hero ? `本編の主人公（この話だけの設定）：${hero.name}\n${hero.text}` : '',
    createdAt: Date.now(), updatedAt: Date.now(), leafId: null,
  };
  await openChat(chat);
  closePanels();
  toast(size > 60000 ? '本編が長いので、あらすじを読ませます（この話の設定で「本文まるごと」にも変えられます）' : '本編をまるごと読ませて相談します');
}

// ---------- 新しいチャット ----------
function openNewChat() {
  $('#sheetTitle').textContent = '新しいチャット';
  $('#sheetBody').replaceChildren(
    ...Object.entries(KINDS).map(([k, v]) => h('div', { class: 'row kindrow' }, h('button', { class: 'plain', onclick: () => (k === 'plain' ? openPlainStart() : newChatOf(k)) },
      h('strong', { text: v.name }), h('small', { text: v.desc })))),
    h('p', { class: 'hint', text: '種類は、あとから「この話の設定」でも変えられます。' }),
  );
  show('#sheet');
}

async function newChatOf(kind, promptIds) {
  const chat = blankChat(kind);
  if (promptIds) Object.assign(chat, { promptIds, promptId: promptIds[0] || null });
  await openChat(chat);
  if (kind === 'story' || kind === 'plain') closePanels(); else openSetup();
}

// ふつうのチャット：使うプロンプトをその場で選んで始める（なしでもよい）。前回の選び方を覚えておく。
function openPlainStart() {
  if (!S.prompts.length) { newChatOf('plain', []); return; }
  let chosen = (S.settings.lastPromptsByKind?.plain || []).filter((id) => promptOf(id));
  const start = async (list) => {
    (S.settings.lastPromptsByKind ||= {}).plain = [...list];
    await saveSettings();
    await newChatOf('plain', list);
  };
  const draw = () => {
    $('#sheetTitle').textContent = 'ふつうのチャット';
    $('#sheetBody').replaceChildren(
      h('p', { class: 'hint', text: '付けたいプロンプトを選んでください。いくつでも組み合わせられ、選んだ順に送ります。何も選ばなければ、設定なしの普通のチャットです。' }),
      ...S.prompts.map((p) => {
        const on = chosen.includes(p.id);
        return h('div', { class: `row pick ${on ? 'on' : ''}` }, h('button', { class: 'plain withic', onclick: () => { chosen = on ? chosen.filter((x) => x !== p.id) : [...chosen, p.id]; draw(); } },
          icon(on ? 'boxOn' : 'boxOff'), h('span', { text: p.name || '（名前なし）' }), on && h('small', { class: 'tag', text: `${chosen.indexOf(p.id) + 1}` })));
      }),
      h('div', { class: 'btnrow' },
        h('button', { class: 'primary', text: chosen.length ? `この${chosen.length}つで始める` : 'プロンプトなしで始める', onclick: () => start(chosen) }),
        chosen.length && h('button', { text: 'なしで始める', onclick: () => start([]) }),
        h('button', { text: '戻る', onclick: openNewChat })),
    );
  };
  draw();
  show('#sheet');
}

function openChatMenu() {
  $('#sheetTitle').textContent = 'このチャット';
  const path = pathTo(S.chat.leafId);
  const item = (ic, text, fn) => h('div', { class: 'row' }, h('button', { class: 'plain withic', onclick: fn }, icon(ic), text));
  const foldAll = async (collapsed) => {
    path.forEach((m) => (m.collapsed = collapsed));
    closePanels();
    await db.putMany('messages', path);
  };
  const story = path.filter((m) => !m.side);   // 番外は本文に含めない
  const copy = (list) => navigator.clipboard.writeText(list.map((m) => m.text).join('\n\n')).then(() => { toast('コピーしました'); closePanels(); });
  $('#sheetBody').replaceChildren(...[
    item('pencil', '名前を変える', async () => {
      const name = prompt('チャットの名前', S.chat.title);
      if (name == null) return;
      S.chat.title = name.trim();
      if (S.chats.includes(S.chat)) await db.put('chats', S.chat);
      closePanels();
    }),
    item('search', 'このチャットを検索', () => openFind(S.lastFind || '')),
    S.chat.parentChatId && S.chats.some((c) => c.id === S.chat.parentChatId) && item('book', '本編に戻る', async () => { await openChat(S.chats.find((c) => c.id === S.chat.parentChatId)); closePanels(); }),
    !S.chat.parentChatId && item('book', `この話について相談する${threadsOf(S.chat).length ? `（${threadsOf(S.chat).length}件）` : ''}`, openThreads),
    h('p', { class: 'grouphead', text: '見る・のぞく' }),
    item('pencil', 'キャラの変化を記録する', openGrowth),
    item('phone', 'スマホをのぞく', phone.openPeekSheet),
    item('image', '絵の指示を作る（場面を書いて）', () => art.openArt({ mode: 'free' })),
    item('image', '作った絵の指示（履歴）', () => art.openHistory()),
    item('pencil', `抜き書き${(S.chat.snips || []).length ? `（${S.chat.snips.length}件）` : ''}`, () => snips.openList(false)),
    item('gauge', '使用量（トークン・キャッシュ）', openUsage),
    item('gauge', '通信の記録（エラーの確認用）', openNetLog),
    item('branch', '分岐ツリー', openTree),
    h('p', { class: 'grouphead', text: '整理' }),
    item('summary', `あらすじ（要約）${S.chat.summary ? (S.chat.summaryOn === false ? '（オフ）' : '（あり）') : ''}`, openSummary),
    item('fold', 'すべてたたむ', () => foldAll(true)),
    item('unfold', 'すべてひらく', () => foldAll(false)),
    h('p', { class: 'grouphead', text: '書き出し' }),
    item('copy', '全文をコピー（今見えている枝）', () => copy(story)),
    item('copy', 'AIの文章だけコピー', () => copy(story.filter((m) => m.role === 'assistant'))),
    item('save', 'テキストファイルで保存（全文）', () => saveText(story)),
    item('save', 'テキストファイルで保存（AIの文章だけ）', () => saveText(story.filter((m) => m.role === 'assistant'))),
    item('save', 'AIに読ませる形で保存（ノートブック用）', saveForAI),
  ].filter(Boolean));
  show('#sheet');
}

// 登場人物のカードから、新しいチャットを1回で始める（主人公とプロンプトは今のチャットから引き継ぐ）
async function startFromCard(c) {
  const chat = blankChat();
  chat.charIds = [c.id, ...chat.charIds.filter((id) => S.chars.find((x) => x.id === id)?.type !== 'char')];
  await openChat(chat);
  closePanels();
  if (c.greeting?.trim()) await startWith(c);
  else { S.chat.title = c.name; await saveChat(); render(); }
}

// このチャットの中を検索する。今見ている枝を先に、ほかの枝は後に並べる。
function openFind(query = '') {
  $('#sheetTitle').textContent = 'このチャットを検索';
  const input = h('input', { type: 'text', value: query, placeholder: '探す言葉', enterkeyhint: 'search' });
  const list = h('div', {});
  const onPath = new Set(pathTo(S.chat.leafId).map((m) => m.id));
  const run = () => {
    const q = input.value.trim();
    if (!q) { list.replaceChildren(h('p', { class: 'hint', text: '言葉を入れると、このチャットの全部の枝から探します。' })); return; }
    const hits = [...S.msgs.values()].filter((m) => m.text.includes(q) || (m.label || '').includes(q))
      .sort((a, b) => (onPath.has(b.id) - onPath.has(a.id)) || a.createdAt - b.createdAt);
    list.replaceChildren(
      h('p', { class: 'hint', text: hits.length ? `${hits.length} 件見つかりました${hits.length > 100 ? '（最初の100件を表示）' : ''}` : '見つかりませんでした。' }),
      ...hits.slice(0, 100).map((m) => {
        if (!m.text.includes(q)) return h('div', { class: 'row findrow' }, h('button', { class: 'plain', onclick: () => jumpTo(m, q) },
          h('div', { class: 'd', text: `枝の名前・${stamp(m.createdAt)}${onPath.has(m.id) ? '' : '・別の枝'}` }), h('div', { class: 'snip' }, h('mark', { text: m.label }))));
        const i = m.text.indexOf(q);
        const before = m.text.slice(Math.max(0, i - 24), i).replace(/\s+/g, ' ');
        const after = m.text.slice(i + q.length, i + q.length + 40).replace(/\s+/g, ' ');
        return h('div', { class: 'row findrow' }, h('button', { class: 'plain', onclick: () => jumpTo(m, q) },
          h('div', { class: 'd', text: `${m.role === 'user' ? '自分' : m.side ? '番外' : 'AI'}・${stamp(m.createdAt)}${onPath.has(m.id) ? '' : '・別の枝'}` }),
          h('div', { class: 'snip' }, `${i > 24 ? '…' : ''}${before}`, h('mark', { text: q }), `${after}…`)));
      }));
  };
  input.addEventListener('input', run);
  $('#sheetBody').replaceChildren(input, list);
  run();
  show('#sheet');
  input.focus();
}

async function jumpTo(m, q) {
  if (!pathTo(S.chat.leafId).includes(m)) { S.chat.leafId = deepest(m.id); await saveChat(); }
  const path = pathTo(S.chat.leafId);
  S.showCount = Math.max(S.showCount || PAGE, path.length - path.indexOf(m) + 2);
  if (m.collapsed) { m.collapsed = false; db.put('messages', m); }
  closePanels();
  const el = $(`#messages [data-id="${m.id}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('found');
  setTimeout(() => el.classList.remove('found'), 2200);
  S.lastFind = q;
}

// ---------- 使い方 ----------
async function addGuidePrompt(key) {
  const g = GUIDE_PROMPTS[key];
  if (S.prompts.some((p) => p.name === g.name)) { toast(`プロンプト「${g.name}」はもう入っています。どのチャットでも、この話の設定で選べます`); return; }
  const p = { id: uid(), name: g.name, text: g.text, createdAt: Date.now() };
  S.prompts.push(p);
  await db.put('prompts', p);
  toast(`プロンプト「${g.name}」を追加しました（この話の設定で選べます）`);
}

function openGuide() {
  $('#sheetTitle').textContent = '使い方';
  $('#sheetBody').replaceChildren(...GUIDE.map((g) => h('details', { class: 'card guide' },
    h('summary', { text: g.title }),
    h('ol', {}, g.steps.map((t) => h('li', { text: t }))),
    g.tips?.length && h('ul', { class: 'tips' }, g.tips.map((t) => h('li', { text: t }))),
    g.make && h('div', { class: 'btnrow' }, h('button', { text: `${KINDS[g.make].name}のチャットを作る`, onclick: () => newChatOf(g.make) })),
    g.prompt && h('div', { class: 'btnrow' }, h('button', { text: `プロンプト「${GUIDE_PROMPTS[g.prompt].name}」を追加`, onclick: () => addGuidePrompt(g.prompt) })))));
  show('#sheet');
}

function openStartSheet() {
  $('#sheetTitle').textContent = '人物を選んで始める';
  const cast = S.chars.filter((c) => (c.type || 'char') === 'char');
  const hero = heroOf(S.chat);
  $('#sheetBody').replaceChildren(...[
    h('p', { class: 'hint', text: `選んだ人物で新しいチャットを始めます。始まり方が書いてあれば、そこから始まります。主人公（${hero?.name || 'なし'}）とプロンプトは今のチャットと同じです。` }),
    ...cast.map((c) => h('div', { class: 'row' }, h('button', { class: 'plain withic', onclick: () => startFromCard(c) },
      avatar(c, 'av') || icon('user'), h('span', { text: c.name || '（名前なし）' }), c.greeting?.trim() && h('small', { class: 'tag', text: '始まり方あり' })))),
    !cast.length && h('p', { class: 'hint', text: 'まだ登場人物のカードがありません。歯車 →「キャラ」で作れます。' }),
  ].filter(Boolean));
  show('#sheet');
}

async function startWith(c) {
  const m = { id: uid(), chatId: S.chat.id, parentId: null, role: 'assistant', text: fillNames(S.chat, c.greeting.trim()), createdAt: Date.now() };
  S.msgs.set(m.id, m);
  S.chat.leafId = m.id;
  if (!S.chat.title) S.chat.title = c.name;
  render();
  await Promise.all([db.put('messages', m), saveChat()]);
}

// ---------- 会話の操作 ----------
// 保存してあるメッセージを、APIに送る形にする（テキスト添付は本文に足し、画像は別に渡す）
function apiMessage(m) {
  const texts = filesOf(m).filter((f) => f.kind === 'text').map((f) => `【添付ファイル: ${f.name}】\n${f.text}`);
  return {
    role: m.role,
    text: [m.text, ...texts].filter(Boolean).join('\n\n'),
    images: filesOf(m).filter((f) => f.kind === 'image').map((f) => ({ mime: f.mime, data: f.data })),
  };
}

function renderPending() {
  const box = $('#pending');
  box.hidden = !S.pending.length;
  box.replaceChildren(...S.pending.map((f) => h('button', { onclick: () => { S.pending = S.pending.filter((x) => x !== f); renderPending(); } }, icon(f.kind === 'image' ? 'image' : 'clip'), `${f.name} ✕`)));
  updateBar();
}

async function addFiles(files) {
  for (const f of files) {
    try {
      if (f.type.startsWith('image/')) {
        const url = await toDataUrl(await shrinkImage(f));
        S.pending.push({ kind: 'image', name: f.name, mime: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) });
      } else {
        S.pending.push({ kind: 'text', name: f.name, text: await f.text() });
      }
    } catch (e) {
      alert(`「${f.name}」を読み込めませんでした。\n${e.message}`);
    }
  }
  renderPending();
}

// 差し込みプロンプトを実行する。side は番外（履歴に入れない）、steer は本編の続きとして出す。
function runInsert(ins, parentId = S.chat.leafId ?? null) {
  if (S.busy) return;
  const text = fillNames(S.chat, ins.text).replace(/\{\{char\}\}/gi, '相手役').replace(/\{\{user\}\}/gi, 'ユーザー');
  if (ins.mode === 'steer') return generate(parentId, { extraUser: `（次の指示に沿って、本編の続きを書いてください。この指示文そのものには触れないこと）\n${text}` });
  return generate(parentId, {
    extraUser: `（これは本編には残らない番外の出力です。本編の続きは書かず、次の指示の内容だけを出力してください）\n\n${text}`,
    side: { name: ins.name, text: ins.text },
  });
}

function openInsertSheet() {
  $('#sheetTitle').textContent = '差し込み';
  const list = S.settings.inserts;
  const group = (mode, title, hint) => {
    const items = list.filter((i) => (i.mode || 'side') === mode);
    return items.length ? [h('p', { class: 'grouphead', text: title }), h('p', { class: 'hint', text: hint }),
      ...items.map((i) => h('div', { class: 'row' }, h('button', { class: 'plain withic', onclick: () => { closePanels(); runInsert(i); } }, icon(mode === 'side' ? 'spark' : 'branch'), i.name || '（名前なし）')))] : [];
  };
  $('#sheetBody').replaceChildren(
    ...group('side', '番外として見る', '本編とは別枠で出します。相手には知られず、この先の会話にも影響しません。'),
    ...group('steer', '本編に反映する', '見えない指示として送り、返事は本編の続きになります。'),
    h('div', { class: 'btnrow' }, h('button', { text: '追加・編集する', onclick: () => openSettings('prompts') })),
  );
  show('#sheet');
}

// メッセージの添付。編集で作った枝は、元のメッセージの添付を参照する（画像を二重に保存しない）
const filesOf = (m) => m.files || (m.filesRef && S.fileStore?.get(m.filesRef)) || [];

const continueFrom = (m) => generate(m.id, { extraUser: S.settings.ui.continueText.trim() || '続きを書いてください。' });

async function generate(parentId, opts = {}) {
  if (S.busy) return;
  if (deferred.isWaiting(S.msgs.get(parentId))) { toast('この返事は遅延ティアで順番待ち中です。届いてから続けてください'); return; }
  // この生成の目印と、止めるための仕組み。チャットを切り替えたあとは、古い生成は画面にもうさわらない
  const run = {};
  const abort = new AbortController();
  S.gen = run;
  S.abort = abort;
  const mine = () => S.gen === run;
  let refsText = '';
  if (refsFor(S.chat).length) {
    const chat0 = S.chat;
    S.busy = true;
    $('#btnSend').textContent = '準備中';
    try { refsText = await loadRefs(chat0); } catch (e) {
      if (mine()) { S.busy = false; S.gen = null; S.error = `読ませるほかの話を用意できませんでした。\n${e.message}`; render(); }
      return;
    }
    if (!mine()) return;
    S.busy = false;
    if (S.chat !== chat0 || abort.signal.aborted) { S.gen = null; render(); return; }
  }
  const conn = activeConn();
  const fullPath = pathTo(parentId);
  let cut = summaryCut(S.chat, [...fullPath, {}]);
  if (cut >= fullPath.length || !fullPath.slice(cut).some((x) => !x.side)) cut = 0;
  const history = fullPath.slice(cut).filter((x) => !x.side).map(apiMessage);
  const { system, loaded } = buildSystem(S.chat, history.slice(-4).map((x) => x.text).join('\n'), cut ? S.chat.summary.text : '', refsText);
  const baseHistory = [...history];
  if (opts.extraUser) baseHistory.push({ role: 'user', text: opts.extraUser });
  if (conn?.tailUser?.trim()) baseHistory.push({ role: 'user', text: conn.tailUser });
  const prefill = conn?.tailModel?.trim() ? conn.tailModel : '';
  const messagesFor = (retryNote) => [
    ...baseHistory,
    ...(retryNote ? [{ role: 'user', text: retryNote }] : []),
    ...(prefill ? [{ role: 'assistant', text: prefill }] : []),
  ];
  let got = false;
  let err = '';
  const m = { id: uid(), chatId: S.chat.id, parentId, role: 'assistant', text: prefill && conn.tailJoin ? prefill : '', thought: '', createdAt: Date.now() };
  if (loaded.length) m.loaded = loaded;
  if (opts.side) Object.assign(m, { side: true, sideName: opts.side.name, sideText: opts.side.text });
  m.modelId = conn?.type === 'dummy' ? '' : conn?.model || '';
  m.connId = conn?.id || '';
  noteRecent(conn);
  m.model = modelLabel(conn) + (S.settings.connections.length > 1 && conn?.type !== 'dummy' ? `（${conn.name}）` : '');
  const chat = S.chat;
  const msgs = S.msgs;   // このチャットのメッセージ（途中でチャットを切り替えても、こちらを直す）
  const prevLeaf = chat.leafId;   // 失敗したら、ここに戻す（再生成の前に見ていた返事を見えなくしないため）
  // 遅延ティアで送る接続先：その場では待たず、順番待ちにしておいて、できたら受け取る
  if (conn?.type === 'vertex' && conn.deferred) {
    await deferred.start({ conn, chat, msgs, m, parentId, prevLeaf, system, messages: messagesFor(''), mine });
    return;
  }
  S.msgs.set(m.id, m);
  chat.leafId = m.id;
  S.error = '';
  S.retryLast = null;
  S.editing = null;
  S.busy = true;
  // 返事の書き始めの位置を決めたら、あとは画面を動かさない（文字が増えても上へ押し上げない）。
  // 下に余白を足しておき、返事が短いあいだも、置いた位置が押し戻されないようにする。
  const box0 = $('#messages');
  render();
  box0.classList.add('generating');
  const newEl = box0.querySelector(`[data-id="${m.id}"]`);
  const parEl = parentId && box0.querySelector(`[data-id="${parentId}"]`);
  const top0 = box0.getBoundingClientRect().top;
  const vh0 = box0.clientHeight;
  if (parEl && parEl.offsetHeight < vh0 * 0.6) box0.scrollTop += parEl.getBoundingClientRect().top - top0 - 14;   // 自分の発言を画面の上に
  else if (newEl) box0.scrollTop += newEl.getBoundingClientRect().top - top0 - vh0 * 0.3;                       // 長い発言の続きなら、返事の頭を上寄りに
  updateBar();

  const box = $('#messages');
  const body = box.querySelector(`[data-id="${m.id}"] .body`);
  const ui = S.settings.ui;
  const started = Date.now();
  const waiting = () => S.retryNote || `${m.thought ? '思考中' : '応答待ち'}…${ui.showTimer ? ` ${Math.round((Date.now() - started) / 1000)}秒` : ''}`;
  body.textContent = waiting();
  let queued = false;
  let finished = false;   // 生成が終わって描き直したあとは、もう書き込まない（画像などを文字で上書きしないため）
  const paint = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (finished || S.chat !== chat) return;
      const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      // 生成中にパネルを閉じるなどで画面が描き直されても、今ある吹き出しに書き込む
      const el = box.querySelector(`[data-id="${m.id}"] .body`) || body;
      el.textContent = got || m.text ? m.text : waiting();
      updateBar();
      if (stick && ui.followStream) scrollBottom();
    });
  };

  const ticker = setInterval(() => { if (!m.text) paint(); }, 1000);
  const tries = Number(ui.retries ?? 2);
  let useConn = conn;
  let fellBack = false;
  let retriedStop = false;
  let retryExtra = '';
  for (let attempt = 0; ; attempt++) {
    let stopReason = '';
    try {
      for await (const ev of streamChat(useConn, { session: chat.id, purpose: retryExtra ? '言い換え再送' : attempt > 0 ? `やり直し${attempt}` : fellBack ? '予備モデル' : opts.side ? '番外' : '返事', system, messages: messagesFor(retryExtra), signal: abort.signal })) {
        if (S.retryNote) S.retryNote = '';
        if (ev.text) { m.text += ev.text; got = true; }
        if (ev.thought) m.thought += ev.thought;
        if (ev.notice) m.notice = ev.notice;
        if (ev.stopped) stopReason = ev.stopped;
        if (ev.usage) m.usage = ev.usage;
        paint();
      }
      if (!retriedStop && ui.retryBlocked && !abort.signal.aborted && (stopReason || !got)) {
        retriedStop = true;
        retryExtra = ui.retryPrompt?.trim() || '直前の返事が途中で止まりました。表現や表記を工夫して、内容を損なわずに書き直してください。';
        got = false;
        m.text = prefill && conn.tailJoin ? prefill : '';
        m.thought = '';
        delete m.notice;
        S.retryNote = '返事が止まったため、もう一度やり直しています…';
        paint();
        continue;
      }
      break;
    } catch (e) {
      if (e.name === 'AbortError') break;
      // 混雑（429）・サーバー側のエラー（5xx）・通信の失敗は、返事がまだ1文字も来ていなければ、少し待ってやり直す
      if (!got && e.retryable && attempt < tries) {
        // 待ち時間は少しずつ延ばし、ばらつきも入れる（みんなが同じ瞬間にやり直して、また混むのを避ける）
        const wait = ([3, 6, 10, 20, 30][attempt] || 30) + Math.round(Math.random() * 2);
        m.thought = '';
        S.retryNote = `混んでいるようです。${wait}秒後にやり直します（${attempt + 1}/${tries}）`;
        paint();
        const ok = await new Promise((resolve) => {
          const t = setTimeout(() => resolve(true), wait * 1000);
          abort.signal.addEventListener('abort', () => { clearTimeout(t); resolve(false); }, { once: true });
        });
        S.retryNote = '';
        if (ok) continue;
        break;
      }
      // やり直しても混んでいるときは、決めておいた予備のモデルで返事をもらう
      const backup = conn?.fallbackModel?.trim();
      if (!got && e.status === 429 && backup && !fellBack && backup !== useConn.model) {
        fellBack = true;
        useConn = { ...conn, model: backup };
        m.modelId = backup;
        m.model = backup + (S.settings.connections.length > 1 ? `（${conn.name}）` : '');
        m.notice = `${conn.model} が混んでいたため、予備の ${backup} で返事をもらいました`;
        attempt = -1;   // 予備のモデルでも、やり直しの回数は最初から数える
        continue;
      }
      err = e.message;
      break;
    }
  }
  if (mine()) S.retryNote = '';

  clearInterval(ticker);
  finished = true;
  if (!got) {
    msgs.delete(m.id);
    if (chat.leafId === m.id) chat.leafId = prevLeaf && msgs.has(prevLeaf) ? prevLeaf : parentId;
    if (!err && !abort.signal.aborted) err = m.notice || '返事が空でした。もう一度試してください。';
  }
  if (got) await db.put('messages', m);
  const own = mine();   // 目印を消す前に、自分の生成かどうかを確かめておく
  if (own) {
    S.busy = false;
    S.gen = null;
    S.retryNote = '';
    if (!got && err) { S.error = err; S.retryLast = () => generate(parentId, opts); }
  }
  if (S.chat === chat && own) {
    await saveChat();
    keepReadingPosition(() => { $('#messages').classList.remove('generating'); render(); });
  } else {
    // チャットを切り替えたあとに終わった生成：データだけ保存し、今の画面には触らない
    await db.put('chats', chat);
    if (S.chat?.id === chat.id && !S.busy) {
      if (got && !S.msgs.has(m.id)) S.msgs.set(m.id, m);
      $('#messages').classList.remove('generating');
      render();
    }
  }
  if (got && S.chat === chat && S.settings.summary.auto) {
    const p = pathTo(chat.leafId);
    if (p.length - summaryCut(chat, p) > Number(S.settings.summary.threshold || 40)) summarize(false);
  }
}

async function send() {
  if (S.busy) { S.abort?.abort(); return; }
  if (deferred.isWaiting(S.msgs.get(S.chat.leafId))) { toast('遅延ティアの返事を待っています。届くまで待つか、返事の「取り消す」を押してください'); return; }
  const input = $('#input');
  const text = input.value.trim();
  const leaf = S.msgs.get(S.chat.leafId);
  if (!text && !S.pending.length) {
    if (leaf?.role === 'user') generate(leaf.id);
    else if (leaf) continueFrom(leaf);
    return;
  }
  const m = { id: uid(), chatId: S.chat.id, parentId: S.chat.leafId ?? null, role: 'user', text, createdAt: Date.now() };
  if (S.pending.length) { m.files = S.pending; S.fileStore?.set(m.id, m.files); S.pending = []; renderPending(); }
  S.msgs.set(m.id, m);
  S.chat.leafId = m.id;
  if (!S.chat.title) S.chat.title = (text || m.files[0].name).replace(/\s+/g, ' ').slice(0, 24);
  input.value = '';
  $('#composer').classList.remove('tall');   // 大きくした入力欄は、送ったら元に戻す
  resizeInput();
  saveDraft();
  await Promise.all([db.put('messages', m), saveChat()]);
  generate(m.id);
}

// 枝を切り替える。from（今見ている版）があれば、新しい版の書き出しを同じ高さに置く（画面が飛ばないように）。
// 前の版の書き出しが画面より上にあったときは、新しい版を画面のいちばん上から読めるようにする。
async function switchBranch(target, from) {
  const box = $('#messages');
  const old = from && box.querySelector(`.msg[data-id="${from.id}"]`);
  const boxTop = box.getBoundingClientRect().top;
  const offset = old ? Math.max(0, old.getBoundingClientRect().top - boxTop) : null;
  S.chat.leafId = deepest(target.id);
  S.error = '';
  render();
  const now = offset != null && box.querySelector(`.msg[data-id="${target.id}"]`);
  if (now) { box.scrollTop += now.getBoundingClientRect().top - box.getBoundingClientRect().top - offset; updateBar(); }
  await saveChat();
}

function editMessage(m) {
  S.moreFor = null;
  const isUser = m.role === 'user';
  openEditor({
    title: isUser ? '自分の発言を編集' : m.side ? '番外を編集' : '返事を編集',
    value: m.text,
    done: { label: isUser ? '送り直す' : '別の枝で保存', fn: (v) => saveEdit(m, v, true) },
    extra: [{ label: '上書きだけ（枝を作らない）', fn: (v) => saveEdit(m, v, false) }],
  });
}

async function saveEdit(m, text, asBranch) {
  S.editing = null;
  if (!text.trim()) { render(); return; }
  if (!asBranch) {
    m.text = text;
    await db.put('messages', m);
    render();
    return;
  }
  const copy = { id: uid(), chatId: m.chatId, parentId: m.parentId, role: m.role, text, createdAt: Date.now() };
  if (m.files) copy.filesRef = m.id; else if (m.filesRef) copy.filesRef = m.filesRef;
  S.msgs.set(copy.id, copy);
  S.chat.leafId = copy.id;
  await Promise.all([db.put('messages', copy), saveChat()]);
  if (copy.role === 'user') generate(copy.id);
  else render();
}

// ---------- ゴミ箱 ----------
// 削除したチャットとメッセージは30日間残し、ゴミ箱から戻せる。
const TRASH_DAYS = 30;

// 完全に消す。消すメッセージの添付を参照している枝があれば、添付をそちらへ移す。
async function eraseMessages(list) {
  const gone = new Set(list.map((m) => m.id));
  const byChat = new Map();
  for (const m of list) if (m.files) byChat.set(m.chatId, true);
  const fix = [];
  for (const chatId of byChat.keys()) {
    const all = await db.messagesOf(chatId);
    for (const src of list.filter((m) => m.chatId === chatId && m.files)) {
      // 生きている枝（ゴミ箱に入っていないもの）を優先して、添付の受け継ぎ先にする
      const users = all.filter((x) => x.filesRef === src.id && !gone.has(x.id)).sort((p, q) => (p.deletedAt ? 1 : 0) - (q.deletedAt ? 1 : 0));
      if (!users.length) continue;
      const [heir, ...rest] = users;
      heir.files = src.files; delete heir.filesRef; fix.push(heir);
      for (const r of rest) { r.filesRef = heir.id; fix.push(r); }
      // 開いているチャットなら、画面が持っている同じメッセージにも反映する（あとで古い方で上書き保存されないように）
      if (S.chat?.id === chatId) {
        const live = S.msgs.get(heir.id);
        if (live) { live.files = src.files; delete live.filesRef; }
        for (const r of rest) { const lr = S.msgs.get(r.id); if (lr) lr.filesRef = heir.id; }
        S.fileStore?.delete(src.id);
        S.fileStore?.set(heir.id, heir.files);
      }
    }
  }
  if (fix.length) await db.putMany('messages', fix);
  await db.delMany('messages', [...gone]);
}

async function purgeTrash() {
  const limit = Date.now() - TRASH_DAYS * 86400000;
  const [chats, messages] = await Promise.all([db.all('chats'), db.all('messages')]);
  const oldChats = chats.filter((c) => c.deletedAt && c.deletedAt < limit);
  const oldChatIds = new Set(oldChats.map((c) => c.id));
  const oldMsgs = messages.filter((m) => oldChatIds.has(m.chatId) || (m.deletedAt && m.deletedAt < limit));
  if (oldMsgs.length) await eraseMessages(oldMsgs);
  if (oldChats.length) await db.delMany('chats', [...oldChatIds]);
}

async function openTrash() {
  $('#sheetTitle').textContent = 'ゴミ箱';
  const [chats, messages] = await Promise.all([db.all('chats'), db.all('messages')]);
  const deadChats = chats.filter((c) => c.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt);
  const live = new Map(chats.filter((c) => !c.deletedAt).map((c) => [c.id, c]));
  const groups = new Map();
  for (const m of messages) if (m.deletedAt && live.has(m.chatId)) {
    const g = groups.get(m.trashGroup || m.id) || { id: m.trashGroup || m.id, chat: live.get(m.chatId), list: [] };
    g.list.push(m);
    groups.set(g.id, g);
  }
  const msgGroups = [...groups.values()].map((g) => ({ ...g, head: g.list.find((m) => m.id === g.id) || g.list[0], at: Math.max(...g.list.map((m) => m.deletedAt)) })).sort((a, b) => b.at - a.at);
  const left = (t) => Math.max(1, Math.ceil((t + TRASH_DAYS * 86400000 - Date.now()) / 86400000));
  const snippet = (t) => (t || '（添付のみ）').replace(/\s+/g, ' ').slice(0, 50);
  const row = (title, sub, restore, erase) => h('div', { class: 'trashrow' },
    h('div', { class: 'tmain' }, h('div', { class: 't', text: title }), h('div', { class: 'd', text: sub })),
    h('div', { class: 'acts' }, h('button', { text: '戻す', onclick: restore }), h('button', { class: 'danger', text: '完全に削除', onclick: erase })));
  $('#sheetBody').replaceChildren(...[
    h('p', { class: 'hint', text: `削除したチャットとメッセージは、${TRASH_DAYS}日間ここに残ります。過ぎると自動で完全に削除されます。` }),
    h('p', { class: 'grouphead', text: 'チャット' }),
    ...deadChats.map((c) => row(c.title || '（無題）', `削除 ${stamp(c.deletedAt)}・あと${left(c.deletedAt)}日`,
      async () => { delete c.deletedAt; await db.put('chats', c); S.chats.push(c); toast('チャットを戻しました'); openTrash(); },
      async () => {
        if (!confirm(`「${c.title || '無題'}」を完全に削除します。元に戻せません。`)) return;
        await eraseMessages(await db.messagesOf(c.id)); await db.del('chats', c.id); openTrash();
      })),
    !deadChats.length && h('p', { class: 'hint', text: 'ありません。' }),
    h('p', { class: 'grouphead', text: 'メッセージ' }),
    ...msgGroups.map((g) => row(`${g.head.role === 'user' ? '自分' : g.head.side ? '番外' : 'AI'}：${snippet(g.head.text)}`,
      `${g.chat.title || '（無題）'}${g.list.length > 1 ? `・続き ${g.list.length - 1} 件も` : ''}・あと${left(g.at)}日`,
      () => restoreGroup(g), async () => {
        if (!confirm('このメッセージを完全に削除します。元に戻せません。')) return;
        await eraseMessages(g.list); openTrash();
      })),
    !msgGroups.length && h('p', { class: 'hint', text: 'ありません。' }),
    (deadChats.length || msgGroups.length) && h('div', { class: 'btnrow' }, h('button', { class: 'danger', text: 'ゴミ箱を空にする', onclick: async () => {
      if (!confirm('ゴミ箱の中身をすべて完全に削除します。元に戻せません。')) return;
      await eraseMessages([...messages.filter((m) => m.deletedAt), ...messages.filter((m) => deadChats.some((c) => c.id === m.chatId))]);
      await db.delMany('chats', deadChats.map((c) => c.id));
      openTrash();
    } })),
  ].filter(Boolean));
  show('#sheet');
}

// 戻す。親がまだゴミ箱にあれば、親も一緒に戻す。番外を消したときに付け替えた続きは、番外の下へ戻す。
async function restoreGroup(g) {
  const all = await db.messagesOf(g.chat.id);
  const byId = new Map(all.map((m) => [m.id, m]));
  const back = new Set(g.list.map((m) => m.id));
  let p = byId.get(g.head.parentId);
  while (p) {
    if (p.deletedAt) for (const m of all) if (m.deletedAt && (m.trashGroup || m.id) === (p.trashGroup || p.id)) back.add(m.id);
    p = byId.get(p.parentId);
  }
  const changed = [];
  for (const id of back) {
    const m = byId.get(id);
    delete m.deletedAt; delete m.trashGroup;
    if (m.sideKids) {
      for (const kid of m.sideKids.map((k) => byId.get(k)).filter(Boolean)) if (kid.parentId === m.parentId) { kid.parentId = m.id; changed.push(kid); }
      delete m.sideKids;
    }
    changed.push(m);
  }
  await db.putMany('messages', changed);
  // 今のチャットの続きにあたる部分を戻したなら、表示もその先までつなぐ
  const chat = S.chats.find((c) => c.id === g.chat.id) || g.chat;
  const head = byId.get(g.head.id);
  let top = head;
  while (top.parentId && back.has(top.parentId)) top = byId.get(top.parentId);
  if ((chat.leafId ?? null) === (top.parentId ?? null)) {
    let id = head.prevLeaf && back.has(head.prevLeaf) ? head.prevLeaf : head.id;
    for (;;) {
      const kids = all.filter((m) => m.parentId === id && !m.deletedAt).sort((a, b) => a.createdAt - b.createdAt);
      if (!kids.length) break;
      id = kids[kids.length - 1].id;
    }
    chat.leafId = id;
    delete head.prevLeaf;
    await Promise.all([db.put('chats', chat), db.put('messages', head)]);
  }
  if (S.chat?.id === g.chat.id) await openChat(S.chat);
  toast('メッセージを戻しました');
  openTrash();
}

async function removeMessage(m) {
  if (m.side) {
    if (!S.settings.ui.skipDeleteConfirm && !confirm(`この番外を削除しますか？\nこのあとに続く会話は残ります。（${TRASH_DAYS}日間はゴミ箱から戻せます）`)) return;
    const kids = childrenOf(m.id);
    kids.forEach((k) => { k.parentId = m.parentId; });
    S.msgs.delete(m.id);
    if (S.chat.leafId === m.id) S.chat.leafId = m.parentId;
    Object.assign(m, { deletedAt: Date.now(), trashGroup: m.id, sideKids: kids.map((k) => k.id) });
    S.error = '';
    render();
    await Promise.all([db.putMany('messages', [...kids, m]), saveChat()]);
    return;
  }
  const ids = subtree(m.id);
  const more = ids.length > 1 ? `\nこの先に続く ${ids.length - 1} 件も一緒に消えます。` : '';
  if (!S.settings.ui.skipDeleteConfirm && !confirm(`このメッセージを削除しますか？${more}\n（${TRASH_DAYS}日間はゴミ箱から戻せます）`)) return;
  const onPath = pathTo(S.chat.leafId).includes(m);
  const now = Date.now();
  if (onPath) m.prevLeaf = S.chat.leafId;   // 戻したときに、読んでいた枝の先へ戻れるように
  const trashed = ids.map((id) => Object.assign(S.msgs.get(id), { deletedAt: now, trashGroup: m.id }));
  ids.forEach((id) => S.msgs.delete(id));
  if (onPath) {
    const sibs = childrenOf(m.parentId);
    S.chat.leafId = sibs.length ? deepest(sibs[sibs.length - 1].id) : m.parentId;
  }
  S.error = '';
  render();
  await Promise.all([db.putMany('messages', trashed), saveChat()]);
}

// ---------- パネル ----------
const PANELS = ['#drawer', '#sheet', '#settings', '#phone', '#setup'];

function show(sel, kind = '') {
  if (sel === '#sheet') $('#sheet').dataset.kind = kind;   // どのシートを開いているかの目印（スマホの待ち画面などで使う）
  PANELS.forEach((p) => ($(p).hidden = p !== sel));
  $('#backdrop').hidden = false;
}

function closePanels() {
  flushSaves();
  PANELS.forEach((p) => ($(p).hidden = true));
  $('#backdrop').hidden = true;
  render();
}

const stamp = (t) => new Date(t).toLocaleString('ja-JP', { year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

function pickFile(accept, fn) {
  const el = h('input', { type: 'file', accept, onchange: () => el.files[0] && fn(el.files[0]) });
  el.click();
}

let chatQuery = '';
let chatPerson = '';
let bodyIndex = null;

async function searchChats(q) {
  chatQuery = q.trim();
  if (chatQuery && !bodyIndex) {
    bodyIndex = new Map();
    for (const m of await db.all('messages')) if (!m.deletedAt) bodyIndex.set(m.chatId, `${bodyIndex.get(m.chatId) || ''}\n${m.text}`);
  }
  openDrawer(true);
}

function openDrawer(keepSearch) {
  if (keepSearch !== true) { chatQuery = ''; chatPerson = ''; bodyIndex = null; $('#chatSearch').value = ''; }
  const hit = (c) => (!chatQuery || (c.title || '').includes(chatQuery) || (bodyIndex?.get(c.id) || '').includes(chatQuery))
    && (!chatPerson || (c.charIds || []).includes(chatPerson) || c.heroId === chatPerson);
  const people = (c) => { normalizeChat(c); return [kindOf(c) !== 'story' && `［${KINDS[kindOf(c)].name}］`, [heroOf(c)?.name, [...chatPeople(c).map((x) => x.name), ...guestsOf(c).map((g) => g.name)].join('・')].filter(Boolean).join(' × ')].filter(Boolean).join(' '); };
  const used = S.chars.filter((x) => x.type === 'hero' || (x.type || 'char') === 'char');
  $('#chatPerson').replaceChildren(h('option', { value: '', text: 'すべての人物' }), ...used.map((x) => h('option', { value: x.id, text: x.name || '（名前なし）' })));
  $('#chatPerson').value = used.some((x) => x.id === chatPerson) ? chatPerson : '';
  $('#drawerTools').replaceChildren(
    h('button', { text: '全出力', onclick: exportData }),
    h('button', { text: '取込', onclick: () => pickFile('.json,application/json', (f) => importData(f).then(openDrawer)) }),
    h('button', { text: 'テキスト取込', onclick: () => pickFile('.txt,text/plain', importText) }),
    h('button', { 'aria-label': 'ゴミ箱', class: 'trashbtn', onclick: openTrash }, icon('trash')),
  );
  $('#chatList').replaceChildren(...[...S.chats]
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
    .filter(hit)
    .filter((c) => chatQuery || chatPerson || !(c.parentChatId && S.chats.some((p) => p.id === c.parentChatId)))
    .map((c) => h('div', { class: `chatrow ${c === S.chat ? 'on' : ''}` },
      h('button', { class: 'plain', onclick: async () => { await openChat(c); closePanels(); } },
        h('div', { class: 't' }, c.pinned && icon('pin'), c.title || '（無題）'),
        people(c) && h('div', { class: 'p', text: people(c) }),
        h('div', { class: 'd', text: `作成 ${stamp(c.createdAt)}　更新 ${stamp(c.updatedAt)}${threadsOf(c).length ? `　相談 ${threadsOf(c).length}件` : ''}` })),
      h('div', { class: 'acts' },
        h('button', { class: c.pinned ? 'pinned' : '', 'aria-label': c.pinned ? 'ピン留めを外す' : 'ピン留め', onclick: async () => { c.pinned = !c.pinned; await db.put('chats', c); openDrawer(true); } }, icon('pin')),
        h('button', { 'aria-label': '名前を変える', onclick: async () => {
          const name = prompt('チャットの名前', c.title);
          if (name == null) return;
          c.title = name.trim();
          await db.put('chats', c);
          render();
          openDrawer();
        } }, icon('pencil')),
        h('button', { text: '出力', onclick: () => exportChat(c) }),
        h('button', { text: '複製', onclick: () => duplicateChat(c) }),
        h('button', { class: 'danger', text: '削除', onclick: () => removeChat(c) })),
    )));
  if (!$('#chatList').children.length) $('#chatList').append(h('p', { class: 'hint', text: chatQuery || chatPerson ? '見つかりませんでした。' : 'まだチャットはありません。' }));
  show('#drawer');
}

function liveMessages(all) {
  const byId = new Map(all.map((m) => [m.id, m]));
  return all.filter((m) => !m.deletedAt).map((m) => {
    if (!m.filesRef) return m;
    const src = byId.get(m.filesRef);
    if (src && !src.deletedAt) return m;
    const out = { ...m, files: src?.files || [] };
    delete out.filesRef;
    return out;
  });
}

async function exportChat(c) {
  const messages = liveMessages(await db.messagesOf(c.id));
  const data = { app: 'sousaku-pwa', version: 1, exportedAt: new Date().toISOString(), chats: [c], messages, chars: await packChars([...new Set([...chatChars(normalizeChat(c)), heroOf(c)?.card, ...guestsOf(c).map((g) => g.card)].filter(Boolean))]) };
  await saveFile(new File([JSON.stringify(data)], `${(c.title || 'チャット').replace(/[\\/:*?"<>|\n]/g, '_')}.json`, { type: 'application/json' }));
}

async function duplicateChat(c) {
  const msgs = liveMessages(await db.messagesOf(c.id));
  const ids = new Map(msgs.map((m) => [m.id, uid()]));
  const copy = { ...c, id: uid(), title: `${c.title || '無題'}（複製）`, createdAt: Date.now(), updatedAt: Date.now(), leafId: ids.get(c.leafId) ?? null };
  if (c.summary) copy.summary = { ...c.summary, uptoId: ids.get(c.summary.uptoId) };
  await db.putMany('messages', msgs.map((m) => ({ ...m, id: ids.get(m.id), chatId: copy.id, parentId: m.parentId ? ids.get(m.parentId) : null, ...(m.filesRef ? { filesRef: ids.get(m.filesRef) } : {}) })));
  await db.put('chats', copy);
  S.chats.unshift(copy);
  openDrawer();
  toast('複製しました');
}

async function importText(file) {
  const text = (await file.text()).trim();
  if (!text) { alert('ファイルが空です。'); return; }
  const chat = { ...blankChat(), title: file.name.replace(/\.[^.]+$/, '') };
  const m = { id: uid(), chatId: chat.id, parentId: null, role: 'assistant', text, createdAt: Date.now() };
  chat.leafId = m.id;
  await db.put('messages', m);
  await openChat(chat);
  await saveChat();
  closePanels();
  toast('テキストを新しいチャットとして取り込みました');
}

async function removeChat(c) {
  if (!confirm(`「${c.title || '無題'}」を削除しますか？\n${TRASH_DAYS}日間はゴミ箱から戻せます。`)) return;
  c.deletedAt = Date.now();
  await db.put('chats', c);
  S.chats = S.chats.filter((x) => x !== c);
  if (S.chat === c) await openChat(blankChat());
  openDrawer();
}

function modelEditor(c, onPick, again, star = false) {
  const input = h('input', { type: 'text', placeholder: 'モデル名を入力して追加', autocapitalize: 'off', autocorrect: 'off' });
  const choose = (name) => {
    c.model = name;
    saveSettings();
    if (onPick) onPick(); else again();
  };
  const add = () => {
    const name = input.value.trim();
    if (!name) return;
    if (!c.models.includes(name)) c.models.push(name);
    choose(name);
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  const current = (name) => c.model === name && (!onPick || c.id === S.settings.activeConnId);
  return h('div', {},
    c.models.map((name) => h('div', { class: `row ${current(name) ? 'on' : ''}` },
      h('button', { class: 'plain', text: `${current(name) ? '✔ ' : ''}${name}`, onclick: () => choose(name) }),
      star && h('button', { class: `iconbtn star ${isFav(c, name) ? 'on' : ''}`, text: isFav(c, name) ? '★' : '☆', 'aria-label': isFav(c, name) ? '★を外す' : '★を付ける（いちばん上に出す）', onclick: () => { toggleFav(c, name); again(); } }),
      h('button', { class: 'iconbtn', text: '✕', 'aria-label': '一覧から消す', onclick: () => {
        c.models = c.models.filter((x) => x !== name);
        if (c.model === name) c.model = c.models[0] || '';
        saveSettings();
        again();
      } }))),
    h('div', { class: 'addrow' }, input, h('button', { text: '追加', onclick: add })));
}

// 右から出る「この話の設定」。このチャットだけの選択をまとめる。並びはチャットの種類（物語・グループ会話・相談）で変わる。
function openSetup() {
  flushSaves();
  const chat = S.chat;
  const kind = kindOf(chat);
  const body = $('#setupBody');
  const keep = $('#setup').hidden ? 0 : body.scrollTop;
  const saveChatOnly = () => (S.chats.includes(chat) ? db.put('chats', chat) : null);
  const again = async () => { await saveSettings(); await saveChatOnly(); render(); openSetup(); };
  const row = (on, kind2, label, onclick, card, tag) => h('div', { class: `row pick ${on ? 'on' : ''}` },
    h('button', { class: 'plain withic', onclick }, icon(`${kind2}${on ? 'On' : 'Off'}`), card && avatar(card, 'av sm'), h('span', { text: label }), tag && h('small', { class: 'tag', text: tag })));
  const none = (text) => h('p', { class: 'hint', text });
  const head = (text) => h('h3', { class: 'grouphead', text });
  // カードの行の右に、そのカードのページを開くボタンを付ける
  const withOpen = (el, c) => { el.append(h('button', { class: 'iconbtn openpage', 'aria-label': `${c.name || 'カード'}のページを開く`, onclick: () => openSettings('chars', c.id) }, icon('pencil'))); return el; };

  // 種類
  const setKind = (k) => {
    chat.kind = k;
    if (k === 'consult' || k === 'plain') chat.heroId = null;
    if (k === 'story') chat.charIds = (chat.charIds || []).filter((id) => S.chars.find((c) => c.id === id)?.type !== 'hero');
    again();
  };
  const kindPart = [
    head('チャットの種類'),
    h('div', { class: 'kindseg' }, ...Object.entries(KINDS).map(([k, v]) => h('button', { class: k === kind ? 'on' : '', text: v.name, onclick: () => k !== kind && setKind(k) }))),
    h('p', { class: 'hint', text: KINDS[kind].desc }),
    chat.parentChatId && h('p', { class: 'hint', text: `「${S.chats.find((c) => c.id === chat.parentChatId)?.title || '元の話'}」についての相談です。本編には何も書き込みません。` }),
  ];

  // 主人公（1人）。相談では使わない
  const heroes = S.chars.filter((c) => c.type === 'hero' && !(chat.charIds || []).includes(c.id));
  const setHero = (id) => { chat.heroId = id; if (id !== 'custom' && kind === 'story') S.settings.lastHeroId = id; again(); };
  const custom = (chat.heroCustom ||= { name: '', text: '' });
  const heroPart = kind === 'consult' ? [] : [
    head(kind === 'group' ? '主人公（自分もその場にいるとき）' : '主人公'),
    row(!chat.heroId, 'radio', kind === 'group' ? 'なし（自分は見ているだけ）' : 'なし', () => setHero(null)),
    ...heroes.map((c) => withOpen(row(chat.heroId === c.id, 'radio', c.name || '（名前なし）', () => setHero(c.id), c, notesOf(chat, c.id) && '変化の記録あり'), c)),
    row(chat.heroId === 'custom', 'radio', 'この話だけの主人公を書く', () => setHero('custom')),
    chat.heroId === 'custom' && h('div', { class: 'card inset' },
      field('名前', bound(custom, 'name', () => { saveChatOnly(); render(); }, { type: 'text', placeholder: '例: タイトロープ' })),
      field('設定', bound(custom, 'text', saveChatOnly, { placeholder: '年齢、容姿、立場、相手との関係など。このチャットのときだけ使います。' }, 'textarea')),
      h('div', { class: 'btnrow' }, h('button', { text: 'この主人公をカードとして保存', onclick: async () => {
        if (!custom.name?.trim() && !custom.text?.trim()) { alert('先に名前か設定を書いてください。'); return; }
        const card = { id: uid(), type: 'hero', name: custom.name.trim() || '主人公', core: custom.text, detail: '', keywords: '', greeting: '', createdAt: Date.now() };
        S.chars.push(card);
        await db.put('chars', card);
        chat.heroId = card.id;
        S.settings.lastHeroId = card.id;
        toast('主人公カードに保存しました');
        again();
      } }))),
    kind === 'story' && chat.heroId && chat.heroId !== 'custom' && h('div', { class: 'subacts' },
      h('button', { text: notesOf(chat, chat.heroId) ? 'この話での変化を見る・直す' : 'この話での変化を書く', onclick: () => editNotes(chat, S.chars.find((c) => c.id === chat.heroId), openSetup) })),
  ];

  // 人物・世界設定・資料（いくつでも）
  const ids = (chat.charIds ||= []);
  const toggle = (c) => {
    const i = ids.indexOf(c.id);
    if (i >= 0) ids.splice(i, 1); else ids.push(c.id);
    if (kind === 'story') S.settings.lastCharIds = [...ids];
    applyBg();
    again();
  };
  const cardRows = (list, empty) => [
    ...list.flatMap((c) => [
      withOpen(row(ids.includes(c.id), 'box', c.name || '（名前なし）', () => toggle(c), c, [c.type === 'hero' && '主人公カード', notesOf(chat, c.id) && '変化の記録あり'].filter(Boolean).join('・')), c),
      kind !== 'consult' && isPerson(c) && ids.includes(c.id) && h('div', { class: 'subacts' },
        h('button', { text: notesOf(chat, c.id) ? 'この話での変化を見る・直す' : 'この話での変化を書く', onclick: () => editNotes(chat, c, openSetup) })),
    ]),
    !list.length && none(empty),
  ];
  const people = S.chars.filter((c) => (c.type || 'char') === 'char' || (kind !== 'story' && c.type === 'hero' && c.id !== chat.heroId));
  const guests = guestsOf(chat);
  const guestPart = [
    ...guests.map((g) => h('div', { class: 'guestrow' },
      h('div', { class: 'withic' }, avatar(g.card, 'av sm') || icon('user'), h('span', { class: 't', text: g.name }),
        h('button', { class: 'iconbtn', 'aria-label': '外す', onclick: () => { chat.guests = chat.guests.filter((x) => x.id !== g.id); again(); } }, icon('trash'))),
      h('div', { class: 'hint', text: `${g.src ? `「${g.src.title || '無題'}」` : '（元の話は削除されています）'}の状態。${g.notes ? 'その話で記録した変化も読み込みます。' : 'その話では変化を記録していません。'}` }),
      field('AIに見せる名前', bound(chat.guests.find((x) => x.id === g.id), 'label', () => { saveChatOnly(); render(); }, { type: 'text', placeholder: g.card.name })),
      g.src && g.src.id !== chat.parentChatId && h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!g.story, onchange: (e) => { chat.guests.find((x) => x.id === g.id).story = e.target.checked; again(); } }), 'その話のあらすじも読ませる'))),
    h('div', { class: 'btnrow' }, h('button', { text: '＋ 別の話を経た状態で呼ぶ', onclick: openGuestPicker })),
  ];

  // ほかの話
  const refsPart = [
    ...(chat.refs || []).map((r) => {
      const other = S.chats.find((c) => c.id === r.chatId);
      return other && h('div', { class: 'row pick on' }, h('button', { class: 'plain withic', onclick: openRefs }, icon('book'), `${other.title || '（無題）'}（${r.mode === 'full' ? '本文まるごと' : 'あらすじ'}）`));
    }).filter(Boolean),
    h('div', { class: 'btnrow' }, h('button', { text: (chat.refs || []).length ? '選び直す' : '話を選ぶ', onclick: openRefs })),
  ];

  // プロンプト（1つ）
  // いくつでも選べる。選んだ順に送る（promptId は以前の形式との互換のため、先頭を入れておく）
  const setPrompts = (list) => {
    chat.promptIds = list;
    chat.promptId = list[0] || null;
    (S.settings.lastPromptsByKind ||= {})[kind] = [...list];
    if (kind === 'story') { S.settings.lastPromptIds = [...list]; S.settings.lastPromptId = chat.promptId; }
    again();
  };
  const chosen = promptIdsOf(chat);
  const togglePrompt = (id) => setPrompts(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const promptHint = { story: '', plain: '', group: 'グループ会話の決まり（全員を毎回喋らせない、主人公の台詞を書かない、など）は自動で足されます。いつものロールプレイ用のプロンプトを選んでおけば十分です。', consult: '相談の決まり（ロールプレイしない、率直に指摘する、など）は自動で入ります。説明の仕方や口調など、この相談で守ってほしいことがあれば、それを書いたプロンプトを選んでください（資料ではなく指示として渡します）。' }[kind];

  const noteLabel = { story: '今回の話', plain: '前提（任意）', group: '場の状況', consult: '相談の前提（任意）' }[kind];
  const notePh = { plain: 'いつも前提にしてほしいこと。\n例: 私は小説を書いています。答えは短めに。', story: 'このチャットだけの設定や、話の始まり。\n例: 文化祭の前日。二人がけんかするところから始める。', group: '集まった場所や状況。\n例: 二つの世界が交わった夜の酒場。全員、相手が別の世界の自分たちだと気づいている。', consult: '何を相談したいか、前提にしてほしいこと。\n例: Aルートを本筋にするか迷っている。' }[kind];

  const autoToggle = (kind === 'group' || kind === 'consult') && h('label', { class: 'chk' },
    h('input', { type: 'checkbox', checked: chat.autoRules !== false, onchange: (e) => { chat.autoRules = e.target.checked; again(); } }),
    kind === 'group' ? 'グループ会話の決まりを自動で入れる' : '相談の決まりを自動で入れる（オフにすると、選んだプロンプトだけを送ります）');
  const promptPart = [
    head('プロンプト'),
    chat.autoRules !== false && promptHint && none(promptHint),
    autoToggle,
    none('いくつでも組み合わせられます。選んだ順に送ります（右の番号）。'),
    ...S.prompts.map((p) => row(chosen.includes(p.id), 'box', p.name || '（名前なし）', () => togglePrompt(p.id), null, chosen.includes(p.id) ? `${chosen.indexOf(p.id) + 1}` : '')),
    !S.prompts.length && none('まだありません。'),
  ];
  if (kind === 'plain') {
    body.replaceChildren(...[
      ...kindPart,
      ...promptPart,
      head(noteLabel),
      field('', bound(chat, 'note', saveChatOnly, { 'data-title': noteLabel, placeholder: notePh }, 'textarea')),
      head('資料'),
      ...cardRows(S.chars.filter((c) => c.type === 'doc'), 'まだありません。'),
      h('details', { class: 'more', open: !!(chat.refs || []).length },
        h('summary', { text: `ほかの話を読ませる${(chat.refs || []).length ? `（${chat.refs.length}件）` : ''}` }), ...refsPart),
      h('div', { class: 'btnrow', style: 'margin-top:18px' },
        h('button', { text: 'プロンプトを編集する', onclick: () => openSettings('prompts') }),
        h('button', { text: '資料を作る・編集する', onclick: () => openSettings('chars') })),
    ].flat().filter(Boolean));
    show('#setup');
    body.scrollTop = keep;
    return;
  }

  body.replaceChildren(...[
    ...kindPart,
    ...heroPart,
    head({ story: '相手役・登場人物', group: '参加者', consult: '見てほしいキャラ' }[kind]),
    kind !== 'story' && none(kind === 'group' ? '主人公カードも参加者にできます。同じキャラを別の話の状態で並べたいときは、下の「別の話を経た状態で呼ぶ」から。' : 'カードの内容と、別の話での変化を資料として読ませます。'),
    ...cardRows(people, 'まだありません。下の「カードを作る・編集する」から追加できます。'),
    ...guestPart,
    head('世界設定'),
    ...cardRows(S.chars.filter((c) => c.type === 'world'), 'まだありません。'),
    head('資料'),
    ...cardRows(S.chars.filter((c) => c.type === 'doc'), 'まだありません。'),
    kind === 'consult'
      ? [head('読んでほしい話'), none('選んだ話を資料として読ませます。細部まで見てほしい話は「本文まるごと」、たくさん並べるときは「あらすじ」。'), ...refsPart]
      : h('details', { class: 'more', open: !!(chat.refs || []).length },
        h('summary', { text: `ほかの話を読ませる${(chat.refs || []).length ? `（${chat.refs.length}件）` : ''}` }),
        none('別の話の本文やあらすじを、資料として毎回読ませます。人物だけを呼びたいなら、上の「別の話を経た状態で呼ぶ」のほうが手軽です。'),
        ...refsPart),
    head(noteLabel),
    field('', bound(chat, 'note', saveChatOnly, { 'data-title': noteLabel, placeholder: notePh }, 'textarea')),
    ...promptPart,
    h('div', { class: 'btnrow', style: 'margin-top:18px' },
      h('button', { text: 'カードを作る・編集する', onclick: () => openSettings('chars') }),
      h('button', { text: 'プロンプトを編集する', onclick: () => openSettings('prompts') })),
  ].flat().filter(Boolean));
  show('#setup');
  body.scrollTop = keep;
}

// 別の話を経た状態の人物を選ぶ。その人物が出てきた話を、人物ごとに並べる。
function openGuestPicker() {
  const chat = S.chat;
  $('#sheetTitle').textContent = '別の話を経た状態で呼ぶ';
  const others = S.chats.filter((c) => c.id !== chat.id && !c.parentChatId).sort((a, b) => b.updatedAt - a.updatedAt);
  const usedIn = (card) => others.filter((c) => (c.charIds || []).includes(card.id) || c.heroId === card.id || notesOf(c, card.id));
  const persons = S.chars.filter(isPerson).filter((card) => usedIn(card).length);
  const add = async (card, src) => {
    (chat.guests ||= []).push({ id: uid(), cardId: card.id, from: src.id, label: guestLabel(card, src), story: true });
    if (S.chats.includes(chat)) await db.put('chats', chat);
    render();
    openSetup();
  };
  $('#sheetBody').replaceChildren(...[
    h('p', { class: 'hint', text: 'カードを複製せずに、「Aルートの後のレオ」のような、ある話を経た状態の人物を呼べます。カードの内容に、その話で記録した変化（チャット名 →「キャラの変化を記録する」）を重ねて読ませます。その話のあらすじも読ませるかは、呼んだあとに選べます。' }),
    ...persons.flatMap((card) => [
      h('h3', { class: 'grouphead withic' }, avatar(card, 'av sm'), card.name || '（名前なし）'),
      ...usedIn(card).flatMap((src) => {
        const already = (chat.guests || []).some((g) => g.cardId === card.id && g.from === src.id);
        return [
          h('div', { class: `row pick ${already ? 'on' : ''}` },
            h('button', { class: 'plain withic', disabled: already, onclick: () => add(card, src) }, icon(already ? 'boxOn' : 'boxOff'),
              h('span', { text: src.title || '（無題）' }), h('small', { class: 'tag', text: already ? '呼んでいます' : notesOf(src, card.id) ? '変化の記録あり' : '記録なし' }))),
          !already && !notesOf(src, card.id) && h('div', { class: 'subacts' }, h('button', { text: 'この話での変化を先に記録する', onclick: () => draftGrowth(card, src) })),
        ];
      }),
    ]),
    !persons.length && h('p', { class: 'hint', text: 'ほかのチャットに出てきた人物がいません。' }),
    h('div', { class: 'btnrow' }, h('button', { text: '戻る', onclick: openSetup })),
  ].filter(Boolean));
  show('#sheet');
}

// 上部の主人公ボタン：主人公だけをすぐ切り替える（全部の設定は右上の「この話の設定」）
function openHeroSheet() {
  $('#sheetTitle').textContent = '主人公を選ぶ';
  const chat = S.chat;
  const pick = async (id) => {
    chat.heroId = id;
    if (id !== 'custom') S.settings.lastHeroId = id;
    await saveSettings();
    if (S.chats.includes(chat)) await db.put('chats', chat);
    if (id === 'custom') { openSetup(); return; }
    closePanels();
  };
  const row = (on, label, id, card) => h('div', { class: `row pick ${on ? 'on' : ''}` },
    h('button', { class: 'plain withic', onclick: () => pick(id) }, icon(on ? 'radioOn' : 'radioOff'), card && avatar(card, 'av sm'), label));
  $('#sheetBody').replaceChildren(
    row(!chat.heroId, 'なし', null),
    ...S.chars.filter((c) => c.type === 'hero' && !(chat.charIds || []).includes(c.id)).map((c) => row(chat.heroId === c.id, c.name || '（名前なし）', c.id, c)),
    row(chat.heroId === 'custom', chat.heroId === 'custom' && heroOf(chat) ? `この話だけの主人公（${heroOf(chat).name}）` : 'この話だけの主人公を書く', 'custom'),
    h('div', { class: 'btnrow' }, h('button', { text: 'この話の設定をすべて開く', onclick: openSetup })),
  );
  show('#sheet');
}

function openModelSheet() {
  $('#sheetTitle').textContent = 'モデルを選ぶ';
  const conns = S.settings.connections;
  const use = (c, model) => { S.settings.activeConnId = c.id; if (model) c.model = model; noteRecent(c); saveSettings(); closePanels(); };
  const isNow = (c, model) => c.id === S.settings.activeConnId && c.model === model;
  // いちばん上：★を付けたもの → 最近使ったもの（重なりは1つに）
  const quick = [...(S.settings.favModels || []).map((r) => ({ ...r, fav: true })), ...(S.settings.recentModels || [])]
    .map((r) => ({ ...r, c: conns.find((k) => k.id === r.connId) }))
    .filter((r, i, all) => r.c && r.c.models.includes(r.model) && all.findIndex((q) => q.connId === r.connId && q.model === r.model) === i);
  const quickRow = (r) => h('div', { class: `row quick ${isNow(r.c, r.model) ? 'on' : ''}` },
    h('button', { class: 'plain withic', onclick: () => use(r.c, r.model) }, connBadge(r.c), h('span', { class: 't', text: `${isNow(r.c, r.model) ? '✔ ' : ''}${r.model}` })),
    h('button', { class: `iconbtn star ${r.fav ? 'on' : ''}`, text: r.fav ? '★' : '☆', 'aria-label': r.fav ? '★を外す' : '★を付ける', onclick: () => { toggleFav(r.c, r.model); openModelSheet(); } }));
  $('#sheetBody').replaceChildren(...[
    quick.length && h('h3', { class: 'grouphead', text: 'よく使う' }),
    ...quick.map(quickRow),
    conns.length > 1 && h('h3', { class: 'grouphead', text: '接続先ごと' }),
    ...conns.map((c) => {
      const active = c.id === S.settings.activeConnId;
      const body = c.type === 'dummy'
        ? h('div', { class: `row ${active ? 'on' : ''}` }, h('button', { class: 'plain', text: `${active ? '✔ ' : ''}ダミーAI（通信しません）`, onclick: () => use(c) }))
        : modelEditor(c, () => use(c), openModelSheet, true);
      if (conns.length === 1) return body;
      return h('details', { class: 'connsec', open: active, style: `--cc:${connColor(c)}` },
        h('summary', {}, connBadge(c), h('span', { class: 't', text: c.name || '（名前なし）' }), h('small', { text: active ? '使用中' : c.type === 'dummy' ? '' : `${c.models.length}個` })),
        body);
    }),
  ].filter(Boolean));
  show('#sheet');
}

// ---------- 設定 ----------
function field(label, control, hint) {
  return h('label', { class: 'f' }, label, control, hint && h('div', { class: 'hint', text: hint }));
}

function bound(obj, key, save, props = {}, tag = 'input') {
  const el = h(tag, { ...props, value: obj[key] ?? '' });
  // iPhoneでは入力欄からフォーカスが外れないまま画面を閉じられることがあるので、
  // 入力のたびに値を反映し、少し待ってから保存する。
  let timer = 0;
  const flush = () => { clearTimeout(timer); pendingSaves.delete(flush); save(); };
  el.addEventListener('input', () => {
    obj[key] = el.value;
    clearTimeout(timer);
    pendingSaves.add(flush);
    timer = setTimeout(flush, 700);
  });
  el.addEventListener('change', () => { obj[key] = el.value; flush(); });
  if (tag === 'textarea') tapToEdit(el, (v) => { obj[key] = v; flush(); });
  return el;
}

// ---------- 長い文章の編集画面 ----------
// キーボードが出ると、設定画面の中では文章欄が細い帯しか見えなくなる。
// 長い文章は、見えている範囲いっぱいに広がる専用の画面で編集する。
// 打っている間も少し待って保存し、キャンセルなら元に戻す。
let editorState = null;
function openEditor({ title, value, onInput, done, extra = [] }) {
  const ta = $('#edText');
  editorState = { original: value, onInput, done, timer: 0 };
  $('#edTitle').textContent = title || 'テキストを編集';
  $('#edDone').textContent = done?.label || '完了';
  $('#edFoot').replaceChildren(...extra.map((x) => h('button', { text: x.label, onclick: () => { const v = ta.value; closeEditor(); x.fn(v); } })));
  $('#edFoot').hidden = !extra.length;
  ta.value = value || '';
  $('#editor').hidden = false;
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  ta.scrollTop = ta.scrollHeight;
}
function closeEditor() {
  clearTimeout(editorState?.timer);
  $('#editor').hidden = true;
  $('#edText').blur();
  editorState = null;
}
$('#edText').addEventListener('input', () => {
  const st = editorState;
  if (!st?.onInput) return;
  clearTimeout(st.timer);
  st.timer = setTimeout(() => st.onInput($('#edText').value), 500);
});
$('#edDone').addEventListener('click', () => {
  const st = editorState;
  const v = $('#edText').value;
  closeEditor();
  if (st?.onInput) st.onInput(v);
  st?.done?.fn?.(v);
});
$('#edCancel').addEventListener('click', () => {
  const st = editorState;
  if (st && $('#edText').value !== (st.original || '') && !confirm('編集した内容を取り消して、元に戻しますか？')) return;
  closeEditor();
  if (st?.onInput) st.onInput(st.original || '');
});

// 文章欄をタップしたら編集画面を開く（欄そのものは読むだけにする）
function tapToEdit(el, apply) {
  el.readOnly = true;
  el.classList.add('tapedit');
  el.addEventListener('click', () => {
    const title = el.dataset.title || el.closest('.f')?.firstChild?.textContent?.trim() || el.closest('#sheet') && $('#sheetTitle').textContent || 'テキストを編集';
    openEditor({ title, value: el.value, onInput: (v) => { el.value = v; apply(v); } });
  });
  return el;
}

const pendingSaves = new Set();
const flushSaves = () => [...pendingSaves].forEach((f) => f());

function select(obj, key, options, save, after) {
  const el = h('select', {}, (Array.isArray(options) ? options : Object.entries(options)).map(([value, text]) => h('option', { value, text })));
  el.value = obj[key];
  el.addEventListener('change', () => { obj[key] = el.value; save(); after?.(); });
  return el;
}

const testResults = new Map();   // 接続テストの結果（画面を描き直しても残す）

// 伏せ字の辞書
// 伏せ字を通信側に渡す（全体スイッチがオフなら空にする）
const KEEP_MASK_HINT = '入力や設定の文章で、仮名や「_」区切りになっている語句があれば、誤字として直さず同じ表記のまま出力してください。';
const applyMasks = () => {
  const on = S.settings.masksOn !== false;
  setMasks(on ? S.settings.masks || [] : [], {
    cleanJoiners: on && S.settings.cleanUnderscore !== false,
    autoLearn: on && S.settings.autoLearnMasks !== false,
    keepHint: on && S.settings.maskKeepHint ? KEEP_MASK_HINT : '',
  });
};

function toJoinedWord(word) {
  const chars = Array.from(word);
  return chars.length === 1 ? `_${word}_` : chars.join('_');
}

// 「元の言葉 → 置き換える言葉」を1行ずつ。→ / -> / => / , / タブ のどれで区切ってもよい。元の言葉だけなら「言_葉」の形にする。
function parseMaskLines(text) {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const m = /^(.+?)\s*(?:→|->|=>|⇒|,|，|\t)\s*(.+)$/.exec(line);
    if (m) return { from: m[1].trim(), to: m[2].trim() };
    if (!/\s/.test(line) && line.length <= 30) return { from: line, to: toJoinedWord(line) };
    return null;
  }).filter((x) => x && x.from && x.to && x.from !== x.to);
}

function maskCard() {
  const list = (S.settings.masks ||= []);
  const save = () => { applyMasks(); saveSettings(); };
  const allOn = S.settings.masksOn !== false;
  const bulk = h('textarea', { rows: 4, placeholder: '山田太郎 → 佐藤（仮名）\n株式会社ほげ → A社\n（1行に1組。元の言葉だけを書くと「言_葉」の形になります）' });
  const addBulk = () => {
    const pairs = parseMaskLines(bulk.value);
    if (!pairs.length) { toast('登録できる行がありませんでした（「元の言葉 → 置き換える言葉」の形で書いてください）'); return; }
    let added = 0, updated = 0;
    for (const p of pairs) {
      const cur = list.find((x) => x.from.trim() === p.from);
      if (cur) { cur.to = p.to; cur.on = true; updated++; } else { list.push({ id: uid(), from: p.from, to: p.to, on: true }); added++; }
    }
    S.openCard = 'masks';
    save();
    renderSettings();
    toast(`${added}件追加${updated ? `・${updated}件更新` : ''}しました`);
  };
  const tryIn = h('textarea', { placeholder: '試しに文章を入れると、AIに送られる形が下に出ます。', rows: 2 });
  const tryOut = h('div', { class: 'result' });
  tryIn.addEventListener('input', () => { tryOut.textContent = tryIn.value ? `送られる文章：\n${maskText(tryIn.value)}` : ''; });
  const optCheck = (key, def, label) => h('label', { class: 'chk' },
    h('input', { type: 'checkbox', checked: S.settings[key] ?? def, disabled: !allOn, onchange: (e) => { S.settings[key] = e.target.checked; save(); } }), label);
  const row = (x) => h('div', { class: `maskrow ${x.on === false ? 'off' : ''}` },
    h('input', { type: 'checkbox', checked: x.on !== false, 'aria-label': '使う', onchange: (e) => { x.on = e.target.checked; save(); renderSettings(); } }),
    bound(x, 'from', save, { type: 'text', placeholder: '元の言葉' }),
    h('span', { text: '→' }),
    bound(x, 'to', save, { type: 'text', placeholder: '置き換える言葉' }),
    h('button', { class: 'iconbtn', 'aria-label': '消す', onclick: () => { list.splice(list.indexOf(x), 1); save(); renderSettings(); } }, icon('trash')));
  return h('details', { class: 'card', open: S.openCard === 'masks', ontoggle: (e) => { if (e.target.open) S.openCard = 'masks'; } },
    h('summary', { text: `伏せ字（送る前に置き換える言葉）${list.filter((x) => x.on !== false && x.from && x.to).length ? `・${list.filter((x) => x.on !== false && x.from && x.to).length}件` : ''}` }),
    h('p', { class: 'hint', text: '実名・顧客名・社内用語など、AIのサーバーには送りたくない言葉を登録します。送る直前だけ「置き換える言葉」に差し替え、返ってきた文章は画面に出す前に元の言葉へ戻します。画面・保存・書き出しは元の言葉のままです。すべての接続先と、要約・翻訳・スマホなどにも効きます。' }),
    h('p', { class: 'hint', text: '置き換える言葉は「佐藤（仮名）」「A社」のような、自然な仮の名前がおすすめです。AIがそのまま使ってくれるので、正しく元に戻りやすくなります。普段の文章に出てくる言葉（「さん」「会社」など）は選ばないでください。画像の中の文字は置き換えません。' }),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: allOn, onchange: (e) => { S.settings.masksOn = e.target.checked; save(); renderSettings(); } }), allOn ? '伏せ字を使う（オン）' : '伏せ字を使う（今はすべてオフ。登録はそのまま残っています）'),
    optCheck('cleanUnderscore', true, '日本語のあいだの「_」を表示時に取り除く'),
    optCheck('autoLearnMasks', true, '返事に出てきた「_」区切りの言葉を辞書に自動追加する'),
    optCheck('maskKeepHint', false, '仮名や「_」区切りの表記をそのまま使うようAIに伝える'),
    ...list.map(row),
    h('div', { class: 'btnrow' },
      list.length > 0 && h('button', { text: 'すべてオン', onclick: () => { list.forEach((x) => { x.on = true; }); save(); renderSettings(); } }),
      list.length > 0 && h('button', { text: 'すべてオフ', onclick: () => { list.forEach((x) => { x.on = false; }); save(); renderSettings(); } })),
    h('div', { class: 'f' }, 'まとめて追加', bulk, h('div', { class: 'btnrow' }, h('button', { text: 'まとめて追加する', onclick: addBulk }))),
    h('div', { class: 'btnrow' }, h('button', { text: '＋ 言葉を追加', onclick: () => { list.push({ id: uid(), from: '', to: '', on: true }); S.openCard = 'masks'; save(); renderSettings(); } })),
    list.length > 0 && h('div', { class: 'f' }, '試してみる', tryIn, tryOut));
}

function connCard(c) {
  const isActive = c.id === S.settings.activeConnId;
  const isDummy = c.type === 'dummy';
  const isGemini = c.type === 'vertex' || c.type === 'gemini';
  const again = () => renderSettings();
  const result = h('div', { class: 'result', text: testResults.get(c.id) || '' });

  const test = async (btn) => {
    btn.disabled = true;
    result.textContent = '接続を確認中…';
    let text = '';
    let msg = '';
    const projBefore = projectFor(c);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        for await (const ev of streamChat(c, { purpose: '接続テスト', system: '', messages: [{ role: 'user', text: 'こんにちは。ひとことで返事をしてください。' }] })) {
          if (ev.text) text += ev.text;
        }
        msg = text ? `【成功】つながりました\n返事: ${text}` : '【注意】つながりましたが、返事が空でした。';
        break;
      } catch (e) {
        msg = `【失敗】${e.message}`;
        break;
      }
    }
    testResults.set(c.id, msg);
    if (projectFor(c) !== projBefore) renderSettings();   // 自動で入ったプロジェクト番号を画面にも出す（結果は描き直した画面に引き継ぐ）
    else { result.textContent = msg; btn.disabled = false; }
  };

  const sumText = () => `${c.name || '（名前なし）'}${isActive ? '　✔ 使用中' : ''}`;
  const card = h('details', { class: `card conncard ${isActive ? 'active' : ''}`, open: S.openCard === c.id, style: `--cc:${connColor(c)}` },
    h('summary', { class: 'cardsum' }, connBadge(c), h('span', { class: 'sumtext', text: sumText() })),
    field('名前', bound(c, 'name', () => { saveSettings(); card.querySelector('.sumtext').textContent = sumText(); }, { type: 'text' })),
    h('div', { class: 'f' }, '色と略称（上のモデルのボタンや、モデルを選ぶ画面で見分けるため）',
      h('div', { class: 'swatches conncolors' }, CONN_COLORS.map(([color, name]) =>
        h('button', { class: `swatch ${connColor(c) === color ? 'on' : ''}`, 'aria-label': name, onclick: () => { c.color = color; saveSettings(); again(); render(); } }, h('i', { style: `background:${color}` }), name))),
      bound(c, 'short', () => { saveSettings(); card.querySelector('.cbadge').textContent = connShort(c); render(); }, { type: 'text', maxLength: 4, placeholder: `略称（2〜4文字。空欄なら「${connShort({ ...c, short: '' })}」）` })),
    field('種類', select(c, 'type', CONN_TYPES, saveSettings, again)),
    !isDummy && field('APIキー', bound(c, 'apiKey', () => { if (c.project && c.projectFor !== keyTag(c.apiKey)) { c.project = ''; c.projectFor = ''; c.projectSrc = ''; const pi = card.querySelector('.projinput'); if (pi) pi.value = ''; } saveSettings(); }, { type: 'password', autocomplete: 'off' }), 'この端末の中だけに保存されます。'),
    !isDummy && !isGemini && field('接続先URL', bound(c, 'baseUrl', saveSettings, { type: 'text', placeholder: DEFAULT_BASE_URL, inputMode: 'url' }), '空欄ならOpenRouterにつなぎます。'),
    c.type === 'gemini' && field('接続先URL（任意）', bound(c, 'geminiBaseUrl', saveSettings, { type: 'text', placeholder: GEMINI_BASE_URL, inputMode: 'url', autocapitalize: 'off', autocorrect: 'off' }), '空欄なら標準の Google AI Studio につなぎます。同じ形式の別の入口（中継など）を使うときだけ、…/v1beta までを入れます。'),
    !isDummy && h('div', { class: 'f' }, 'モデル（タップで選ぶ。チャット画面上部のモデル名からも切り替えられます）', modelEditor(c, null, again)),
    !isDummy && field('温度（空欄＝おまかせ）', bound(c, 'temperature', saveSettings, { type: 'number', step: '0.1', min: '0', max: '2', inputMode: 'decimal' }), 'Gemini 4 など新しいモデルは温度に対応していません。空欄のままにしてください。古いモデルでは、高いほど自由な文章、低いほど安定した文章になります。'),
    !isDummy && field('最大出力トークン（空欄＝おまかせ）', bound(c, 'maxTokens', saveSettings, { type: 'number', min: '1', inputMode: 'numeric' })),
    !isDummy && field('思考の設定', select(c, 'thinkMode', { none: '指定しない（モデルの標準）', level: '思考レベルで指定（Gemini 3 以降）', budget: '思考予算で指定（Gemini 2.5 など古いモデル）' }, saveSettings, again)),
    !isDummy && c.thinkMode === 'budget' && field('思考予算', bound(c, 'thinkBudget', saveSettings, { type: 'number', inputMode: 'numeric' }), '0＝思考しない、-1＝自動。Gemini 4 では使えません（エラーになります）。'),
    !isDummy && c.thinkMode === 'level' && field('思考レベル', select(c, 'thinkLevel', { low: '低', medium: '中', high: '高', xhigh: '最高（Gemini 4 Hydrogen のみ）', minimal: '最小（Gemini 3 系のみ）' }, saveSettings), 'Gemini 4 は 低・中・高 の3段階です。対応していない段階を選ぶとエラーになります。'),
    !isDummy && h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!c.showThoughts, onchange: (e) => { c.showThoughts = e.target.checked; saveSettings(); } }), '思考の内容を表示する'),
    (c.type === 'openai' || c.type === 'gemini') && field('', h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!c.sendSession, onchange: (e) => { c.sendSession = e.target.checked; saveSettings(); } }), '会話ごとのIDを付けて送る（OpenCode Go 用）'),
      'OpenCode Go では必須です（付けないと「x-opencode-session がない」というエラー 400 になります）。チャットごとに決まったIDを送るだけで、中身や個人の情報は含みません。ほかの接続先ではオフのままにしてください。'),
    isDummy && field('返す文章（空欄＝受け取った文章をそのまま返す）', bound(c, 'dummyText', saveSettings, { placeholder: '画像URLや長文を入れて、表示の確認に使えます。' }, 'textarea'), 'APIを使わずに、画面の動き・分岐・画像表示などを試すための接続先です。料金はかかりません。'),
!isDummy && h('details', { class: 'sub' },
      h('summary', { text: 'ダミープロンプト（上級者向け）' }),
      h('div', { class: 'hint', text: '送信するたびに、会話の最後へ自動で付け足す文章です。画面や履歴には残りません。空欄なら何もしません。' }),
      field('ダミーUserプロンプト', bound(c, 'tailUser', saveSettings, { placeholder: '例: 上記の続きを、設定を守って書いてください。' }, 'textarea')),
      field('ダミーModelプロンプト（返事の書き出し）', bound(c, 'tailModel', saveSettings, { placeholder: '例: 承知しました。続きを書きます。' }, 'textarea'), 'モデルによっては対応しておらず、エラーになることがあります。'),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!c.tailJoin, onchange: (e) => { c.tailJoin = e.target.checked; saveSettings(); } }), 'ダミーModelの文章を返事の先頭につなげて表示する')),
c.type === 'vertex' && h('div', { class: 'connstatus' },
      h('strong', { text: '今の送り先' }),
      h('div', { text: `プロジェクト：${projectFor(c) ? `${projectFor(c)}（${c.projectSrc === 'auto' ? 'エラー文から自動' : '手入力'}）` : 'なし（キーの持ち主のプロジェクト）'}` }),
      h('div', { text: `リージョン：${c.location ? (projectFor(c) ? c.location : `${c.location}（プロジェクトが分かるまでは、キーのプロジェクトの既定の場所）`) : '指定なし（キーのプロジェクトの既定の場所）'}` }),
      h('div', { class: 'url', text: vertexUrl(c, c.model || 'モデル名').replace('?alt=sse', '') }),
      c.project && !projectFor(c) && h('div', { class: 'warn', text: `※プロジェクト欄の「${c.project}」は、前のAPIキーのときに入ったものなので使っていません。` })),
    c.type === 'vertex' && h('details', { class: 'sub', open: !!c.location },
      h('summary', { text: `リージョン（場所）${c.location ? `：${c.location}` : ''}` }),
      h('div', { class: 'hint', text: '新しいモデル（gemini-4-carbon など）は、global にしかないことがあります。「見つからない」エラーが出たら global にしてください。指定しない場合は、プロジェクトの既定の場所で動きます。' }),
      field('リージョン', select(c, 'location', [['', '指定しない（プロジェクトの既定）'], ['global', 'global（おすすめ）'], ['us', 'us（米国）'], ['eu', 'eu（欧州）'], ['asia-northeast1', 'asia-northeast1（東京）'], ['asia-southeast1', 'asia-southeast1（シンガポール）'], ['us-central1', 'us-central1（米国中部）']], saveSettings, again)),
      field('プロジェクト（番号またはID）', bound(c, 'project', () => { c.projectFor = c.project.trim() ? keyTag(c.apiKey) : ''; c.projectSrc = c.project.trim() ? 'manual' : ''; saveSettings(); }, { class: 'projinput', type: 'text', placeholder: '例: 123456789012', autocapitalize: 'off', autocorrect: 'off', inputMode: 'text' }), '空のままでも、最初に呼んだときに自動で入ります。入らないときは、Google Cloud の画面にあるプロジェクト番号を入れてください。')),
c.type === 'vertex' && h('details', { class: 'sub', open: !!c.deferred },
      h('summary', { text: `遅延で送る（遅延ティア・半額）${c.deferred ? '：オン' : ''}` }),
      h('div', { class: 'hint', text: 'オンにすると、この接続先の返事は「遅延ティア」で頼みます。料金は半分ですが、その場では返ってこず、順番待ちのあと（数分〜最大24時間）に届きます。届くまでアプリを閉じていても大丈夫です。遅延ティアは API キーでは使えないので、専用の中継（relay/deferred-worker.js）が必要です。対応モデル：gemini-4-argon、gemini-4-carbon、gemini-4-neon、gemini-4-hydrogen、gemini-3.1-pro-preview など。' }),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!c.deferred, onchange: (e) => { c.deferred = e.target.checked; saveSettings(); again(); render(); } }), '遅延ティアで送る'),
      field('中継のURL', bound(c, 'deferredUrl', saveSettings, { type: 'text', placeholder: 'https://narra-deferred.〇〇.workers.dev', inputMode: 'url', autocapitalize: 'off', autocorrect: 'off' })),
      field('合言葉', bound(c, 'deferredToken', saveSettings, { type: 'text', class: 'secret', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: false, placeholder: '中継に入れたものと同じ' }), 'この端末にだけ保存します（書き出しファイルには入りません）。')),
    !isDummy && field('混んでいるときの予備のモデル', select(c, 'fallbackModel', [['', '使わない'], ...c.models.map((name) => [name, name])], saveSettings), '自動のやり直しでも「混雑（429）」が続いたとき、このモデルで返事をもらいます。返事の下に、予備で返事したことが表示されます。'),
    isGemini && field('安全フィルター', select(c, 'safety', { default: '指定しない（標準）', BLOCK_ONLY_HIGH: '弱め', BLOCK_NONE: 'ブロックしない' }, saveSettings)),
    h('div', { class: 'btnrow' },
      !isActive && h('button', { class: 'primary', text: 'この接続を使う', onclick: () => { S.settings.activeConnId = c.id; saveSettings(); again(); } }),
      h('button', { text: '接続テスト', onclick: (e) => test(e.target) }),
      c.type === 'vertex' && h('button', { text: '遅延ティアが使えるか試す', onclick: async (e) => {
        const btn = e.target;
        btn.disabled = true;
        result.textContent = '遅延ティアに短い依頼を送っています…';
        let msg;
        try {
          const r = await probeDeferred(c);
          const ok = r.status && r.tier === 'deferred';
          msg = ok
            ? `【使えます】遅延ティアで受け付けられました（状態：${r.status}）。\n${r.cancelled === 'cancelled' ? '確認のための依頼は、順番待ちのうちに取り消しました（料金はかかりません）。' : r.cancelled || '依頼はすでに終わっていたので、取り消しは不要でした。'}`
            : `【注意】返事は来ましたが、遅延ティアとして受け付けられたか分かりませんでした。\n状態：${r.status || '不明'}／ティア：${r.tier || '不明'}${r.cancelled ? `\n取り消し：${r.cancelled}` : ''}`;
        } catch (err) {
          const auth = err.status === 401 || err.status === 403;
          msg = `【使えません】${err.message}${auth ? '\n\nAPIキーでは、遅延ティアの窓口（Interactions API）を使えない可能性が高いです。Google アカウントでのログインが必要な方式のようです。' : ''}`;
        }
        result.textContent = msg;
        testResults.set(c.id, msg);
        btn.disabled = false;
      } }),
      h('button', { class: 'danger', text: '削除', onclick: () => {
        if (!confirm(`接続先「${c.name}」を削除しますか？`)) return;
        S.settings.connections = S.settings.connections.filter((x) => x !== c);
        if (isActive) S.settings.activeConnId = S.settings.connections[0]?.id ?? null;
        saveSettings(); again();
      } }),
    ),
    result,
  );
  card.addEventListener('toggle', () => { if (card.open) S.openCard = c.id; else if (S.openCard === c.id) S.openCard = null; });
  return card;
}

function insertCard(i) {
  const saveIns = () => { i.savedAt = Date.now(); saveSettings(); };
  const card = h('details', { class: 'card', open: S.openCard === i.id },
    h('summary', { text: i.name || '（名前なし）' }),
    field('名前', bound(i, 'name', () => { saveIns(); card.querySelector('summary').textContent = i.name || '（名前なし）'; }, { type: 'text' })),
    field('出し方', select(i, 'mode', { side: '番外として別枠に出す（会話には影響しない）', steer: '本編に反映する（返事が続きになる）' }, saveIns)),
    field('指示', bound(i, 'text', saveIns, { class: 'big' }, 'textarea')),
    h('div', { class: 'btnrow' }, h('button', { class: 'danger', text: '削除', onclick: () => {
      if (!confirm(`「${i.name}」を削除しますか？`)) return;
      S.settings.inserts = S.settings.inserts.filter((x) => x !== i);
      saveSettings();
      renderSettings();
    } })),
  );
  card.addEventListener('toggle', () => { if (card.open) S.openCard = i.id; else if (S.openCard === i.id) S.openCard = null; });
  return card;
}

function promptCard(p) {
  const save = () => db.put('prompts', p);
  const card = h('details', { class: 'card', open: S.openCard === p.id },
    h('summary', { text: p.name || '（名前なし）' }),
    field('名前', bound(p, 'name', () => { save(); card.querySelector('summary').textContent = p.name || '（名前なし）'; }, { type: 'text' })),
    field('内容', bound(p, 'text', save, { class: 'big', placeholder: '文体の指示、ロールプレイの決まりごと、世界設定などを書きます。' }, 'textarea')),
    h('div', { class: 'btnrow' }, h('button', { class: 'danger', text: '削除', onclick: async () => {
      if (!confirm(`プロンプト「${p.name}」を削除しますか？`)) return;
      S.prompts = S.prompts.filter((x) => x !== p);
      await db.del('prompts', p.id);
      renderSettings();
    } })),
  );
  card.addEventListener('toggle', () => { if (card.open) S.openCard = p.id; else if (S.openCard === p.id) S.openCard = null; });
  return card;
}

const TIDY_PROMPT = `あなたは編集者です。ユーザーが渡すロールプレイ用の設定文を、内容を変えずに整理して、次のJSONだけを出力してください。前置きや説明、コードブロックの記号は書かないでください。

{"name": "人物の名前", "core": "...", "detail": "...", "keywords": ["..."], "greeting": "..."}

- core: 毎回読み込む要点。名前、外見、一人称や口調、性格、相手との関係、必ず守るルールを、箇条書きで800字以内にまとめる。
- detail: core に入らなかった細かい設定すべて。背景、世界観、隠し設定、台詞の例、展開の案など。情報を削らない。
- keywords: この人物を指す呼び名（名前、愛称、肩書き）の配列。
- greeting: 冒頭の場面（イントロ、最初のメッセージ）があれば一字一句そのまま。なければ空文字。
- 同じ内容が重複している箇所は1つにまとめる。
- 設定の中身や表現を言い換えたり、和らげたり、付け足したりしない。`;

async function tidyCard(c, btn) {
  const source = [c.core, c.detail, c.greeting && `【イントロ】\n${c.greeting}`].filter(Boolean).join('\n\n');
  if (!source.trim()) { alert('先に設定文を貼り付けてください。'); return; }
  if (!confirm(`今選んでいるモデル（${modelLabel(activeConn())}）に設定文を送り、整理したカードを新しく作ります。\n元のカードはそのまま残ります。`)) return;
  btn.disabled = true;
  btn.textContent = '整理中…（1分ほどかかることがあります）';
  try {
    let out = '';
    for await (const ev of streamChat({ ...activeConn(), tailUser: '', tailModel: '' }, { purpose: 'AI整理', system: TIDY_PROMPT, messages: [{ role: 'user', text: source }] })) {
      if (ev.text) out += ev.text;
      if (ev.notice && !out) throw new Error(ev.notice);
    }
    const json = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    const made = {
      id: uid(), type: c.type || 'char', createdAt: Date.now(),
      name: `${json.name || c.name}（整理版）`,
      core: String(json.core || ''), detail: String(json.detail || ''),
      keywords: [].concat(json.keywords || []).join('、'), greeting: String(json.greeting || c.greeting || ''),
    };
    S.chars.push(made);
    await db.put('chars', made);
    openCharPage(made.id);
    toast('整理したカードを作りました');
  } catch (e) {
    alert(`整理できませんでした。\n${e instanceof SyntaxError ? 'AIの返事が決まった形になっていませんでした。もう一度試すか、別のモデルで試してください。' : e.message}`);
    btn.disabled = false;
    btn.replaceChildren(icon('spark'), 'AIに整理してもらう');
  }
}

// ---------- キャラの一覧とページ ----------
// 歯車 →「キャラ」は一覧だけを出し、押したカードは同じ画面の中で1枚ずつのページとして開く（S.charPage）。
const firstLine = (t) => (t || '').trim().split('\n')[0].slice(0, 40);

// 一覧の1行
function charRow(c) {
  const type = c.type || 'char';
  return h('div', { class: 'row charrow' }, h('button', { class: 'plain withic', onclick: () => openCharPage(c.id) },
    avatar(c, 'av') || h('span', { class: 'av blank' }, icon(type === 'world' || type === 'doc' ? 'book' : 'user')),
    h('span', { class: 'cr' }, h('span', { class: 't', text: c.name || '（名前なし）' }), h('small', { text: firstLine(c.core) || '（まだ何も書いていません）' }))));
}

function openCharPage(id) {
  S.charPage = id;
  renderSettings();
  $('#settingsBody').scrollTop = 0;
  $('#settings').scrollTop = 0;
}

// たたんでおく欄。見出しに、中身の1行目を出す（開かなくても何が入っているか分かる）
function fold(c, key, title, preview, ...kids) {
  const el = h('details', { class: 'sec', open: !!S.charOpen?.[`${c.id}:${key}`] },
    h('summary', {}, h('span', { class: 't', text: title }), h('small', { text: preview || '（なし）' })), ...kids);
  el.addEventListener('toggle', () => { (S.charOpen ||= {})[`${c.id}:${key}`] = el.open; });
  return el;
}

// 1枚ずつのページ
function charPage(c) {
  const save = () => db.put('chars', c);
  const type = c.type || 'char';
  const simple = type === 'hero' || type === 'doc';
  const person = type === 'char' || type === 'hero';
  const bgPick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (!bgPick.files[0]) return;
    try { c.bg = await shrinkImage(bgPick.files[0]); await save(); applyBg(); renderSettings(); } catch (e) { alert(`この画像は読み込めませんでした。\n${e.message}`); }
  } });
  const iconPick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (!iconPick.files[0]) return;
    try { c.icon = await shrinkImage(iconPick.files[0], 256); await save(); renderSettings(); render(); } catch (e) { alert(`この画像は読み込めませんでした。\n${e.message}`); }
  } });
  const title = h('strong', { class: 'cptitle', text: c.name || '（名前なし）' });
  const keys = (c.keywords || '').trim();
  return [
    h('div', { class: 'cphead' },
      h('button', { class: 'plain back', onclick: () => { S.charPage = null; renderSettings(); } }, '‹ 一覧'),
      title),
    h('div', { class: 'card charpage' },
      person && h('div', { class: 'iconrow' },
        avatar(c, 'av lg') || h('span', { class: 'av lg blank' }, icon('user')),
        h('div', { class: 'btnrow' },
          h('button', { text: c.icon ? 'アイコンを変える' : 'アイコン画像を選ぶ', onclick: () => iconPick.click() }),
          c.icon && h('button', { class: 'danger', text: '外す', onclick: async () => { delete c.icon; await save(); renderSettings(); render(); } })),
        iconPick),
      field('名前', bound(c, 'name', () => { save(); title.textContent = c.name || '（名前なし）'; }, { type: 'text' })),
      field('種類', select(c, 'type', CHAR_TYPES, () => { save(); renderSettings(); })),
      simple
        ? field(type === 'doc' ? '本文' : '設定', bound(c, 'core', save, { class: 'big', placeholder: type === 'doc' ? '設定資料やこれまでの本文などを、そのまま貼り付けます。' : '年齢、容姿、性格、立場など。話によって主人公を変えたいときは、カードを複数作って切り替えます。' }, 'textarea'), `これを選んだチャットで、毎回まるごとAIに渡されます。${type === 'doc' ? `（今 ${(c.core || '').length.toLocaleString()} 文字）` : ''}`)
        : field(type === 'world' ? '基本（いつも読み込む）' : '核（いつも読み込む）', bound(c, 'core', save, { class: 'big', placeholder: type === 'world' ? '世界のあらまし、時代、決まりごとなど。短くまとめます。' : '性格、口調、一人称、外見など。他のアプリ用に書いた設定文を、そのまままるごと貼り付けても大丈夫です。' }, 'textarea'), 'このチャットで使うと決めたら、毎回AIに渡されます。'),
      !simple && fold(c, 'detail', type === 'world' ? '詳細・キーワード' : '詳細・キーワード', [firstLine(c.detail), keys && `キーワード：${keys}`].filter(Boolean).join('　'),
        field(type === 'world' ? '詳細（キーワードが出たときだけ読み込む）' : '詳細（名前が出たときだけ読み込む）', bound(c, 'detail', save, { class: 'big', placeholder: type === 'world' ? '地名、組織、用語、歴史など。長くても大丈夫です。' : '過去、人間関係、細かい設定、台詞の例など。長くても大丈夫です。' }, 'textarea'), '直近4つのメッセージに、名前か下のキーワードが出てきたときだけAIに渡されます。'),
        field('キーワード（「、」で区切る）', bound(c, 'keywords', save, { type: 'text', placeholder: type === 'world' ? '例: 王都、騎士団、魔法学院' : '例: ひよ、日和、先輩' })),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!c.alwaysDetail, onchange: (e) => { c.alwaysDetail = e.target.checked; save(); } }), '詳細もいつも読み込む（名前やキーワードが出なくても）')),
      type === 'char' && fold(c, 'greeting', '始まり方', firstLine(c.greeting),
        field('始まり方（最初のメッセージ）', bound(c, 'greeting', save, { class: 'big', placeholder: '新しいチャットでこの人物を選ぶと、「この始まり方で始める」ボタンが出ます。空欄なら出ません。' }, 'textarea'))),
      person && fold(c, 'growth', 'これまでの変化（どの話でも）', firstLine(c.growth),
        field('これまでの変化（いつも読み込む）', bound(c, 'growth', save, { class: 'big', placeholder: 'ほかの話を経て変わった性格、深まった過去、関係の変化など。チャット名 →「キャラの変化を記録する」から書き足せます。' }, 'textarea'), 'このカードを使うどのチャットでも、毎回AIに渡されます。話ごとの変化は、それぞれのチャットに記録されます。')),
      person && fold(c, 'look', '絵用の見た目', art.lookPreview(c), ...art.lookEditor(c, save, renderSettings)),
      type === 'char' && fold(c, 'bg', '背景画像', c.bg ? '設定済み' : '',
        h('div', { class: 'hint', text: 'この人物を使うチャットの背景になります。' }),
        h('div', { class: 'btnrow' },
          h('button', { text: c.bg ? '画像を変える' : '画像を選ぶ', onclick: () => bgPick.click() }),
          c.bg && h('button', { class: 'danger', text: 'やめる', onclick: async () => { delete c.bg; await save(); applyBg(); renderSettings(); } }),
          bgPick))),
    h('div', { class: 'btnrow' },
      type === 'char' && h('button', { class: 'primary', onclick: () => startFromCard(c) }, icon('play'), 'この人物で新しく始める'),
      type === 'char' && h('button', { onclick: (e) => tidyCard(c, e.currentTarget) }, icon('spark'), 'AIに整理してもらう'),
      h('button', { text: '複製', onclick: async () => {
        const copy = { ...c, id: uid(), name: `${c.name || '名前なし'}（複製）`, createdAt: Date.now() };
        S.chars.push(copy);
        await db.put('chars', copy);
        openCharPage(copy.id);
        toast('複製しました');
      } }),
      h('button', { class: 'danger', text: '削除', onclick: async () => {
        if (!confirm(`「${c.name}」を削除しますか？`)) return;
        S.chars = S.chars.filter((x) => x !== c);
        await db.del('chars', c.id);
        S.charPage = null;
        renderSettings();
      } })),
  ];
}

// 人物アイコン（Blob）を表示用のURLにする。同じ画像は使い回す。
const iconUrls = new WeakMap();
function iconUrl(c) {
  if (!(c?.icon instanceof Blob)) return '';
  if (!iconUrls.has(c.icon)) iconUrls.set(c.icon, URL.createObjectURL(c.icon));
  return iconUrls.get(c.icon);
}
const avatar = (c, cls = 'av') => (iconUrl(c) ? h('img', { class: cls, src: iconUrl(c), alt: '' }) : null);

const toDataUrl = (blob) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
const packChars = (list) => Promise.all(list.map(async (c) => {
  const out = { ...c };
  for (const k of ['bg', 'icon']) if (c[k] instanceof Blob) out[k] = await toDataUrl(c[k]);
  return out;
}));
const unpackChars = (list) => Promise.all(list.map(async (c) => {
  const out = { ...c };
  for (const k of ['bg', 'icon']) {
    if (typeof c[k] !== 'string') continue;
    if (c[k].startsWith('data:image/')) out[k] = await (await fetch(c[k])).blob(); else delete out[k];   // 外部のアドレスは読みに行かない
  }
  return out;
}));

async function refreshApp() {
  try {
    for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
  } catch { /* 消せなくても読み込み直しは試す */ }
  location.reload();
}

// 起動に失敗したときの画面。データには触れず、書き出しと更新だけできるようにする。
function showFatal(e) {
  $('#messages').replaceChildren(h('div', { class: 'errbox' },
    `アプリの起動に失敗しました。保存してあるデータは消えていません。\n\n（${e?.message || e}）`,
    h('div', { class: 'btnrow' },
      h('button', { text: 'データをファイルに書き出す', onclick: () => exportData().catch((x) => alert(`書き出せませんでした。\n${x.message}`)) }),
      h('button', { text: 'キャッシュを削除して開き直す', onclick: refreshApp }))));
}

// しばらく書き出していなければ、上に知らせを出す
function checkBackup() {
  const last = S.settings.lastBackupAt || 0;
  const newest = Math.max(0, ...S.chats.map((c) => c.updatedAt || 0));
  const days = Math.floor((Date.now() - last) / 86400000);
  const due = S.chats.length && newest > last && days >= 7 && Date.now() > (S.settings.backupSnoozeUntil || 0);
  const bar = $('#backupBar');
  bar.hidden = !due;
  if (!due) return;
  bar.replaceChildren(
    h('span', { text: last ? `前回のバックアップから${days}日経っています。` : 'まだ一度もバックアップしていません。' }),
    h('button', { class: 'primary', text: '書き出す', onclick: exportData }),
    h('button', { text: 'あとで', onclick: async () => { S.settings.backupSnoozeUntil = Date.now() + 3 * 86400000; await saveSettings(); bar.hidden = true; } }));
}

async function exportData() {
  const [allChats, allMessages, prompts, chars, bg] = await Promise.all([db.all('chats'), db.all('messages'), db.all('prompts'), db.all('chars'), db.kvGet('bg')]);
  const chats = allChats.filter((c) => !c.deletedAt);
  const deadChats = new Set(allChats.filter((c) => c.deletedAt).map((c) => c.id));
  const messages = liveMessages(allMessages.filter((m) => !deadChats.has(m.chatId)));
  // 設定も入れる（APIキーは入れない）
  const settings = {
    connections: S.settings.connections.map(({ apiKey, deferredToken, ...rest }) => rest),   // キーと合言葉は入れない
    activeConnId: S.settings.activeConnId, ui: S.settings.ui, summary: S.settings.summary, art: S.settings.art, artHistory: S.settings.artHistory,
    masks: S.settings.masks, masksOn: S.settings.masksOn, cleanUnderscore: S.settings.cleanUnderscore, autoLearnMasks: S.settings.autoLearnMasks, maskKeepHint: S.settings.maskKeepHint,
    showImages: S.settings.showImages, bg: bg instanceof Blob ? await toDataUrl(bg) : null,
  };
  // 巨大な1本の文字列を作るとメモリ不足で失敗しやすいので、1件ずつ小分けにしてファイルにする
  const parts = [`{"app":"sousaku-pwa","version":1,"exportedAt":"${new Date().toISOString()}"`];
  for (const [key, list] of Object.entries({ chats, messages, prompts, chars: await packChars(chars), inserts: S.settings.inserts })) {
    parts.push(`,"${key}":[`);
    list.forEach((item, i) => parts.push((i ? ',' : '') + JSON.stringify(item)));
    parts.push(']');
  }
  parts.push(`,"settings":${JSON.stringify(settings)}}`);
  const saved = await saveFile(new File(parts, `sousaku-backup-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' }));
  if (saved !== false) {
    S.settings.lastBackupAt = Date.now();
    await saveSettings();
    $('#backupBar').hidden = true;
  }
}

async function saveFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = h('a', { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// 1つの保存場所に、ファイルの中身を合わせる。同じものは、保存日時が新しいほうを残す。
const stampOf = (x, store) => x.savedAt || (store === 'chats' ? x.updatedAt : 0) || 0;
async function mergeInto(store, list) {
  const local = new Map((await db.all(store)).map((x) => [x.id, x]));
  const put = [];
  const r = { added: 0, updated: 0, kept: 0 };
  for (const item of list) {
    const cur = local.get(item.id);
    if (!cur) { put.push(item); r.added++; continue; }
    if (stampOf(cur, store) > stampOf(item, store)) { r.kept++; continue; }
    if (store !== 'chars' && JSON.stringify(cur) === JSON.stringify(item)) continue;
    put.push(item);
    r.updated++;
  }
  if (put.length) await db.putMany(store, put, { keepStamp: true });
  return r;
}

async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'sousaku-pwa') throw new Error('このアプリの書き出しファイルではありません。');
    // 手元のほうが新しいものは上書きしない。ファイルにしかないものは足す。
    const total = { added: 0, updated: 0, kept: 0 };
    for (const [store, list] of [['chats', data.chats], ['messages', data.messages], ['prompts', data.prompts], ['chars', await unpackChars(data.chars || [])]]) {
      const r = await mergeInto(store, list || []);
      for (const k in total) total[k] += r[k];
    }
    let insChanged = false;
    for (const ins of data.inserts || []) {
      const i = S.settings.inserts.findIndex((x) => x.id === ins.id);
      if (i < 0) { S.settings.inserts.push(ins); insChanged = true; total.added++; }
      else if ((S.settings.inserts[i].savedAt || 0) > (ins.savedAt || 0)) total.kept++;
      else if (JSON.stringify(S.settings.inserts[i]) !== JSON.stringify(ins)) { S.settings.inserts[i] = ins; insChanged = true; total.updated++; }
    }
    if (insChanged) await saveSettings();
    if (data.settings && confirm('このファイルには設定（接続先・表示・要約など）も入っています。今の設定を、ファイルの設定に置き換えますか？\nAPIキーは入っていないので、今のものがそのまま使われます。\n「キャンセル」なら設定は今のまま、チャットなどだけを読み込みます。')) {
      const st = data.settings;
      const keys = new Map(S.settings.connections.map((c) => [c.id, c]));
      if (Array.isArray(st.connections) && st.connections.length) {
        const fromFile = st.connections.map((c) => ({ ...c, apiKey: keys.get(c.id)?.apiKey || '', deferredToken: keys.get(c.id)?.deferredToken || '' }));
        const localOnly = S.settings.connections.filter((c) => !fromFile.some((f) => f.id === c.id));   // この端末にだけある接続先は残す
        S.settings.connections = [...fromFile, ...localOnly];
      }
      if (st.activeConnId) S.settings.activeConnId = st.activeConnId;
      for (const k of ['ui', 'summary', 'art']) if (st[k]) S.settings[k] = { ...S.settings[k], ...st[k] };
      if (Array.isArray(st.artHistory)) S.settings.artHistory = st.artHistory;
      if (st.showImages != null) S.settings.showImages = st.showImages;
      if (Array.isArray(st.masks)) {
        S.settings.masks = st.masks;
        S.settings.masksOn = st.masksOn;
        for (const k of ['cleanUnderscore', 'autoLearnMasks', 'maskKeepHint']) if (st[k] !== undefined) S.settings[k] = st[k];
        applyMasks();
      }
      if (typeof st.bg === 'string' && st.bg.startsWith('data:image/')) await db.kvSet('bg', await (await fetch(st.bg)).blob());
      await saveSettings();
    }
    await loadAll();
    if (!$('#settings').hidden) renderSettings();
    toast(`読み込みました（新しく追加 ${total.added}・更新 ${total.updated}${total.kept ? `・手元が新しいので残した ${total.kept}` : ''}）`);
    if (total.kept) alert(`読み込みました。\n\n新しく追加：${total.added} 件\nファイルの内容で更新：${total.updated} 件\n手元のほうが新しいので残した：${total.kept} 件\n\n（件数は、チャット・メッセージ・プロンプト・カードなどを1つずつ数えています）`);
  } catch (e) {
    alert(`読み込めませんでした。\n${e.message}`);
  }
}

function renderSettings() {
  flushSaves();
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  const body = $('#settingsBody');
  if (S.tab === 'conn') {
    body.replaceChildren(
      h('p', { class: 'hint', text: '「✔ 使用中」の接続先でチャットします。入力した内容は自動で保存されます。' }),
      ...S.settings.connections.map(connCard),
      h('button', { class: 'wide', text: '＋ 接続先を追加', onclick: () => {
        const c = newConn();
        c.name = '新しい接続先';
        S.settings.connections.push(c);
        S.settings.activeConnId ??= c.id;
        S.openCard = c.id;
        saveSettings(); renderSettings();
      } }),
      maskCard(),
    );
  } else if (S.tab === 'prompts') {
    body.replaceChildren(
      h('p', { class: 'hint', text: '執筆用・ロールプレイ用などを保存しておき、チャット画面右上の「この話の設定」で切り替えます。' }),
      ...S.prompts.map(promptCard),
      h('button', { class: 'wide', text: '＋ プロンプトを追加', onclick: async () => {
        const p = { id: uid(), name: '新しいプロンプト', text: '', createdAt: Date.now() };
        S.prompts.push(p);
        S.openCard = p.id;
        await db.put('prompts', p);
        renderSettings();
      } }),
      h('h3', { class: 'grouphead', text: '差し込みプロンプト' }),
      h('p', { class: 'hint', text: '会話の途中で、入力欄の左の ✦ から呼び出す指示です。日記・夢・掲示板のような番外や、「エンディングへ向かう」のような進行の指示を登録しておけます。{{char}} は登場人物、{{user}} は主人公の名前に置き換わります。' }),
      ...S.settings.inserts.map(insertCard),
      h('button', { class: 'wide', text: '＋ 差し込みプロンプトを追加', onclick: () => {
        const i = { id: uid(), name: '新しい差し込み', mode: 'side', text: '', savedAt: Date.now() };
        S.settings.inserts.push(i);
        S.openCard = i.id;
        saveSettings();
        renderSettings();
      } }),
      h('button', { class: 'wide', style: 'margin-top:8px', text: '見本を追加し直す', onclick: () => {
        const have = new Set(S.settings.inserts.map((i) => i.name));
        const add = DEFAULT_INSERTS.filter((i) => !have.has(i.name)).map((i) => ({ id: uid(), ...i }));
        S.settings.inserts.push(...add);
        saveSettings();
        renderSettings();
        toast(add.length ? `${add.length} 件追加しました` : '見本はすべて入っています');
      } }),
    );
  } else if (S.tab === 'chars') {
    const open = S.charPage && S.chars.find((c) => c.id === S.charPage);
    if (open) { body.replaceChildren(...charPage(open).filter(Boolean)); return; }
    S.charPage = null;
    const add = async (type, label) => {
      const c = { id: uid(), name: `新しい${label}`, type, core: '', detail: '', keywords: '', greeting: '', createdAt: Date.now() };
      S.chars.push(c);
      await db.put('chars', c);
      openCharPage(c.id);
    };
    const filter = S.charFilter || '';
    const section = (type, title, hint, label) => (filter && filter !== type ? [] : [
      h('h3', { class: 'grouphead', text: title }),
      hint && h('p', { class: 'hint', text: hint }),
      ...S.chars.filter((c) => (c.type || 'char') === type).map(charRow),
      h('button', { class: 'wide', text: `＋ ${label}を追加`, onclick: () => add(type, label) }),
    ]);
    body.replaceChildren(...[
      h('p', { class: 'hint', text: 'ここはカードの保管庫です。押すと、そのカードのページが開きます。チャットで使うものは、チャット画面右上の「この話の設定」で選びます。' }),
      h('div', { class: 'kindseg charfilter' }, ...[['', 'すべて'], ['hero', '主人公'], ['char', '登場人物'], ['world', '世界'], ['doc', '資料']].map(([k, label]) =>
        h('button', { class: filter === k ? 'on' : '', text: label, onclick: () => { S.charFilter = k; renderSettings(); } }))),
      ...section('hero', '主人公', '自分が演じる・語る人物。一度きりの主人公なら、カードを作らずに「この話の設定」で直接書けます。', '主人公'),
      ...section('char', '登場人物', '相手役や脇役。人数が多くても、詳細は名前が出た人の分だけ読み込まれます。', '登場人物'),
      ...section('world', '世界設定', '舞台や用語。キーワードが出たときだけ詳細を読み込みます（他のアプリの「ロアブック」と同じ働きです）。', '世界設定'),
      ...section('doc', '資料', '設定をまとめたテキストを、分けずにまるごと読み込ませたいとき用です。', '資料'),
      (!filter || filter === 'doc') && h('button', { class: 'wide', style: 'margin-top:8px', text: '＋ テキストファイルから資料を追加（複数可）', onclick: () => {
        const el = h('input', { type: 'file', accept: '.txt,.md,text/plain,text/markdown', multiple: true, onchange: async () => {
          for (const f of el.files) {
            const c = { id: uid(), name: f.name.replace(/\.[^.]+$/, ''), type: 'doc', core: await f.text(), detail: '', keywords: '', greeting: '', createdAt: Date.now() };
            S.chars.push(c);
            await db.put('chars', c);
          }
          renderSettings();
          toast(`${el.files.length} 件の資料を追加しました`);
        } });
        el.click();
      } }),
    ].filter(Boolean));
  } else if (S.tab === 'ui') {
    const ui = S.settings.ui;
    const save = () => { saveSettings(); applyUi(); };
    const bgPicker = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { if (bgPicker.files[0]) { await setBg(bgPicker.files[0]); S.hasBg = true; renderSettings(); } } });
    const range = (key, min, max) => {
      const el = h('input', { type: 'range', min, max, value: ui[key] });
      el.addEventListener('input', () => { ui[key] = Number(el.value); applyUi(); el.parentElement.firstChild.textContent = el.parentElement.firstChild.textContent.replace(/\d+％/, `${el.value}％`); });
      el.addEventListener('change', save);
      return el;
    };
    const check = (key, label, hint) => h('div', {},
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!ui[key], onchange: (e) => { ui[key] = e.target.checked; save(); } }), label),
      hint && h('div', { class: 'hint', text: hint }));
    body.replaceChildren(
      h('div', { class: 'card' },
        h('strong', { text: '配色' }),
        h('div', { class: 'swatches' }, Object.entries(THEMES).map(([key, [name, color]]) =>
          h('button', { class: `swatch ${ui.theme === key ? 'on' : ''}`, onclick: () => { ui.theme = key; save(); renderSettings(); } },
            h('i', { style: `background:${color}` }), name))),
        h('div', { class: 'hint', text: '「自動」はiPhoneのライト／ダーク設定に合わせます。' })),
      h('div', { class: 'card' },
        h('strong', { text: '文字' }),
        field('本文の文字サイズ', select(ui, 'fontSize', [['14', '小'], ['16', '標準'], ['18', '大'], ['20', '特大']], save)),
        field('本文の書体', select(ui, 'font', [['gothic', 'ゴシック体（標準）'], ['mincho', '明朝体（小説向け）']], save)),
        field('行の間隔', select(ui, 'lineHeight', [['1.6', '狭め'], ['1.75', '標準'], ['2', '広め'], ['2.3', 'とても広め']], save)),
        check('paper', 'AIの返事を吹き出しにせず、紙面のように表示する', '長い地の文を読みやすくします。自分の発言と番外は吹き出しのままです。'),
        check('readFoldUser', '読むモードでは、自分の発言をたたんでおく', '最初の一言だけ見え、押すと開きます（もう一度押すとたたみます）。読むモードを出ると元に戻ります。')),
      h('div', { class: 'card' },
        h('strong', { text: '背景画像' }),
        h('div', { class: 'btnrow' },
          h('button', { text: S.hasBg ? '画像を変える' : '画像を選ぶ', onclick: () => bgPicker.click() }),
          S.hasBg && h('button', { class: 'danger', text: '背景をやめる', onclick: async () => { await db.del('kv', 'bg'); S.hasBg = await applyBg(); renderSettings(); } }),
          bgPicker),
        field(`背景の薄さ（${ui.bgVeil}％）`, range('bgVeil', 0, 100), '大きいほど画像が薄くなり、文字が読みやすくなります。'),
        h('div', { class: 'hint', text: 'ここで選ぶのは全体の背景です。登場人物のカードに背景画像を付けると、その人物を使うチャットではそちらが優先されます。' }),
        field(`吹き出しの濃さ（${ui.bubbleAlpha}％）`, range('bubbleAlpha', 20, 100), '小さいほど吹き出しが透けて、背景が見えます。')),
      h('div', { class: 'card' },
        h('strong', { text: '画像URLの短縮書き' }),
        h('div', { class: 'hint', text: 'ベースURLを入れておくと、AIが [[ひより/笑顔]] と書いただけで画像として表示します。プロンプトには「画像は [[キャラ名/表情]] の形で書く」と指示してください。空欄なら使いません。' }),
        field('ベースURL', bound(ui, 'imgBase', save, { type: 'text', placeholder: 'https://example.netlify.app/', inputMode: 'url', autocapitalize: 'off' })),
        field('拡張子', bound(ui, 'imgExt', save, { type: 'text', placeholder: '.avif', autocapitalize: 'off' }))),
      h('div', { class: 'card' },
        h('strong', { text: '操作' }),
        check('replaceUser', '設定文の「User」を主人公の名前に置き換える', '主人公を選んでいるチャットで、キャラ設定や始まり方に書かれた「User」「{{user}}」を主人公の名前に変えてからAIに渡します。'),
        field('キーボードが出ているときの、入力欄の下の余白', select(ui, 'kbGap', [['auto', '自動'], ['0', 'なし'], ['40', '小'], ['72', '中'], ['100', '大'], ['130', '特大']], save), '入力欄の下や送信ボタンがキーボードに隠れるときは大きく、入力欄とキーボードの間が空きすぎるときは小さくしてください。'),
        check('scrollbar', '右端にスクロールバーを表示する', '指でつまんで動かすと、長い会話をすばやく移動できます。'),
        field('「続き」ボタンでAIに送る指示', bound(ui, 'continueText', save, { type: 'text' }), '最後の返事の下の「続き」を押すと、この文章をこっそり送って続きを書かせます。画面には残りません。'),
        check('followStream', '返事が届いている間、文字に合わせて画面を下へ送る', 'オフ（おすすめ）なら、自分の発言を画面の上に置いて、返事はその下に伸びていきます。読んでいる途中で画面が動きません。'),
        check('showTimer', '返事を待っている間、秒数を表示する'),
        check('enterSend', 'Enterキーで送信する', 'オンにすると、iPhoneのキーボードでは「改行」キーで送信されます（改行できなくなります）。外付けキーボードやPC向けです。Shift+Enterで改行できます。'),
        check('skipDeleteConfirm', 'メッセージ削除のときに確認しない'),
        field('混んでいるときの自動やり直し', select(ui, 'retries', [['0', 'しない'], ['1', '1回まで'], ['2', '2回まで'], ['3', '3回まで'], ['4', '4回まで'], ['5', '5回まで']], save), '「利用上限（429）」やサーバーのエラーで失敗したとき、少し待って自動でやり直します。返事が途中まで来ていたらやり直しません。'),
        check('retryBlocked', '返事が空や中断で終わったとき、1回だけ自動でやり直す', '文字数上限以外の理由で返事が止まったとき、下の指示を添えてもう一度だけ送ります。画面や履歴には残りません。'),
        field('やり直すときに添える指示（空欄なら言い換えを促す）', bound(ui, 'retryPrompt', save, { 'data-title': 'やり直すときに添える指示', placeholder: '例: 表現を穏やかに言い換えて、続きを書いてください。' }, 'textarea'))),
      h('div', { class: 'card' },
        h('strong', { text: 'メッセージのボタン' }),
        field('ボタンの出し方', select(ui, 'toolsMode', { always: 'いつも表示する', tap: '吹き出しをタップしたときだけ表示する' }, save), '「タップしたときだけ」でも、最後のメッセージにはいつも表示されます。'),
        check('compactTools', 'よく使うボタンだけ出し、ほかは「…」にまとめる', '編集・コピー・削除・文字数・番号や使用量は「…」を押すと出ます。'),
        field('ボタンの色', select(ui, 'toolStyle', [['theme', '配色に合わせる'], ['color', '色分けする（緑・橙・赤など）'], ['plain', '色を付けない']], save)),
        check('showMeta', '番号・モデル名・時刻・使用量を表示する')),
    );
  } else {
    const usage = h('p', { class: 'hint', text: '' });
    navigator.storage?.estimate?.().then(async (e) => {
      const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
      usage.textContent = `保存しているデータ: 約 ${mb(e.usage || 0)}（チャット ${S.chats.length} 件）。この端末で使える目安: ${mb(e.quota || 0)}`;
    }).catch(() => {});
    const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => picker.files[0] && importData(picker.files[0]) });
    body.replaceChildren(
      h('div', { class: 'card' },
        h('strong', { text: '書き出し（バックアップ）' }),
        h('p', { class: 'hint', text: 'チャット・枝分かれ・プロンプト・キャラ表を1つのファイルに保存します。APIキーは含まれません。' }),
        h('button', { class: 'primary', text: 'ファイルに書き出す', onclick: exportData })),
      h('div', { class: 'card' },
        h('strong', { text: '読み込み' }),
        h('p', { class: 'hint', text: '書き出したファイルを読み込みます。今あるチャットは消えません。同じチャットやメッセージは、手元とファイルのうち新しく保存されたほうを残します。' }),
        h('button', { text: 'ファイルを選ぶ', onclick: () => picker.click() }), picker),
      h('div', { class: 'card' },
        h('strong', { text: 'キャッシュ削除・アプリを更新' }),
        h('p', { class: 'hint', text: 'アプリ本体のキャッシュ（一時保存）を削除して、最新版を読み込み直します。新しい機能が反映されないときや、動きが重い・おかしいときに押してください。チャット・設定・APIキーは消えません。' }),
        h('button', { text: 'キャッシュを削除して開き直す', onclick: refreshApp })),
      usage,
      h('div', { class: 'card' },
        h('strong', { text: 'すべて消す' }),
        h('p', { class: 'hint', text: 'チャット・プロンプト・接続先（APIキー）をすべて削除します。元に戻せません。' }),
        h('button', { class: 'danger', text: '全データを削除する', onclick: async () => {
          if (!confirm('チャット・プロンプト・APIキーをすべて削除します。\n本当によろしいですか？')) return;
          if (!confirm('元に戻せません。先に「ファイルに書き出す」でバックアップを取りましたか？\nOKを押すと削除します。')) return;
          await Promise.all(['chats', 'messages', 'prompts', 'chars', 'kv'].map(async (st) => db.delMany(st, (await db.all(st)).map((x) => x.id ?? x.key))));
          try { Object.keys(localStorage).filter((k) => k.startsWith('sousaku:')).forEach((k) => localStorage.removeItem(k)); } catch { /* 消せなくても続ける */ }
          location.reload();
        } })),
      h('p', { class: 'hint', text: 'データはこの端末のブラウザ内に保存されています。ホーム画面のアイコンを削除すると消えるので、ときどき書き出しておくと安心です。' }),
    );
  }
}

function openSettings(tab, charId) {
  if (tab) S.tab = tab;
  S.charPage = charId || null;
  if (S.tab === 'conn') S.openCard ??= S.settings.activeConnId;
  renderSettings();
  show('#settings');
}

// ---------- 起動 ----------
function resizeInput() {
  const el = $('#input');
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
}

async function loadAll() {
  await purgeTrash().catch(() => {});
  setTimeout(checkBackup, 1500);
  const [settings, prompts, allChats, chars] = await Promise.all([db.kvGet('settings'), db.all('prompts'), db.all('chats'), db.all('chars')]);
  const chats = allChats.filter((c) => !c.deletedAt);
  S.chars = chars.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const uiDefaults = S.settings.ui;
  Object.assign(S.settings, settings);
  S.settings.ui = { ...uiDefaults, ...settings?.ui };
  S.settings.masks ||= [];
  applyMasks();
  if (!S.settings.ui.retriesV3) { if (S.settings.ui.retries === '2') S.settings.ui.retries = '3'; S.settings.ui.retriesV3 = true; }
  if (!S.settings.ui.toolStyle) S.settings.ui.toolStyle = S.settings.ui.toolColors === false ? 'plain' : 'theme';
  if (S.settings.lastHeroId === undefined) {
    const isHero = (id) => chars.find((c) => c.id === id)?.type === 'hero';
    S.settings.lastHeroId = (S.settings.lastCharIds || []).find(isHero) ?? null;
    S.settings.lastCharIds = (S.settings.lastCharIds || []).filter((id) => !isHero(id));
  }
  if (!Array.isArray(S.settings.inserts)) S.settings.inserts = DEFAULT_INSERTS.map((i) => ({ id: uid(), ...i }));
  // 更新で増えた見本は、一度だけ自動で足す（自分で消した見本や、書き換えた見本には触らない）
  const FIRST_PRESETS = ['日記', '夢をのぞく', '心の声', '周りの噂（掲示板）', 'その頃、別の場所では', 'スマホの中身（文字版）', '状況メモ', '次の展開の候補', '場面を切り替える', 'エンディングへ向かう', '最終回を書く'];
  const seen = new Set(S.settings.presetsSeen || FIRST_PRESETS);
  const have = new Set(S.settings.inserts.map((i) => i.name));
  const added = DEFAULT_INSERTS.filter((i) => !seen.has(i.name) && !have.has(i.name));
  if (added.length) S.settings.inserts.push(...added.map((i) => ({ id: uid(), ...i })));
  const seenChanged = DEFAULT_INSERTS.some((i) => !(S.settings.presetsSeen || []).includes(i.name));
  S.settings.presetsSeen = DEFAULT_INSERTS.map((i) => i.name);
  if (added.length || seenChanged) await saveSettings();
  if (added.length) setTimeout(() => toast(`差し込みに新しい見本が増えました：${added.map((i) => i.name).join('、')}`), 1200);
  S.settings.summary = { connId: '', model: '', auto: false, threshold: 40, keep: 10, ...settings?.summary };
  S.settings.art = { ...ART_DEFAULTS, ...settings?.art };
  applyUi();
  const hasBg = await applyBg();
  S.hasBg = hasBg;
  deferred.schedule(2000);   // 待っている遅延ティアの返事があれば、すぐ様子を見に行く
  for (const c of S.settings.connections) {
    c.location ??= '';
    c.fallbackModel ??= '';
    c.project ??= '';
    if (!Array.isArray(c.models)) c.models = c.type === 'openai' ? [] : [...DEFAULT_MODELS];
    if (c.model && !c.models.includes(c.model)) c.models.unshift(c.model);
  }
  S.prompts = prompts.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  S.chats = chats;
  if (!S.settings.connections.length) {
    const c = newConn();
    S.settings.connections.push(c);
    S.settings.activeConnId = c.id;
    await saveSettings();
  }
  await openChat(S.chats.find((c) => c.id === (S.chat?.id ?? S.settings.lastChatId)) || blankChat());
}

$('#btnSend').addEventListener('click', send);
$('#input').addEventListener('input', () => { resizeInput(); clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 400); });
$('#input').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  if (e.metaKey || e.ctrlKey || (S.settings.ui.enterSend && !e.shiftKey)) { e.preventDefault(); send(); }
});
let jumpTimer = 0;
$('#btnBottom').addEventListener('click', scrollBottom);
$('#btnTop').addEventListener('click', () => { $('#messages').scrollTop = 0; });
$('#messages').addEventListener('scroll', updateBar, { passive: true });
window.addEventListener('resize', updateBar);
$('#scrollbar').addEventListener('pointerdown', (e) => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('drag'); dragBar(e); });
$('#scrollbar').addEventListener('pointermove', (e) => { if (e.currentTarget.classList.contains('drag')) dragBar(e); });
for (const ev of ['pointerup', 'pointercancel']) $('#scrollbar').addEventListener(ev, (e) => e.currentTarget.classList.remove('drag'));
$('#messages').addEventListener('scroll', () => {
  const box = $('#messages');
  $('#btnBottom').hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 300;
  $('#btnTop').hidden = box.scrollTop < 300;
  // ジャンプボタンはスクロール中だけ出し、止まったら消す（メッセージのボタンに重ならないように）
  document.querySelectorAll('.jump').forEach((b) => b.classList.add('show'));
  clearTimeout(jumpTimer);
  jumpTimer = setTimeout(() => document.querySelectorAll('.jump').forEach((b) => b.classList.remove('show')), 2500);
}, { passive: true });
$('#btnInsert').addEventListener('click', openInsertSheet);
$('#btnExpand').addEventListener('click', () => {
  const tall = $('#composer').classList.toggle('tall');
  $('#btnExpand').setAttribute('aria-label', tall ? '入力欄を小さくする' : '入力欄を大きくする');
  resizeInput();
  $('#input').focus();
});
$('#btnAttach').addEventListener('click', () => {
  const el = h('input', { type: 'file', accept: 'image/*,.txt,.md,text/plain,text/markdown', multiple: true, onchange: () => addFiles(el.files) });
  el.click();
});
$('#btnDrawer').addEventListener('click', openDrawer);
$('#chatSearch').addEventListener('input', (e) => searchChats(e.target.value));
$('#btnStartWith').addEventListener('click', openStartSheet);
$('#btnGuide').addEventListener('click', openGuide);
$('#chatPerson').addEventListener('change', (e) => { chatPerson = e.target.value; openDrawer(true); });
$('#btnNewChat').addEventListener('click', openNewChat);
$('#btnSettings').addEventListener('click', () => openSettings());
$('#btnSetup').addEventListener('click', openSetup);
$('#heroChip').addEventListener('click', () => (['consult', 'plain'].includes(kindOf(S.chat)) ? openSetup() : openHeroSheet()));
$('#modelChip').addEventListener('click', openModelSheet);
// ---------- 読むモード ----------
// 上部・入力欄・操作ボタンを隠して本文だけにする。出入りしても、読んでいる位置を保つ。
function keepReadingPosition(change) {
  const box = $('#messages');
  const top = box.getBoundingClientRect().top;
  const anchor = [...box.querySelectorAll('.msg')].find((el) => el.getBoundingClientRect().bottom > top + 4);
  const offset = anchor ? anchor.getBoundingClientRect().top - top : 0;
  const id = anchor?.dataset.id;
  change();
  // 描き直しで部品が作り直されていたら、同じメッセージを番号で探し直す
  const now = anchor?.isConnected ? anchor : id && box.querySelector(`.msg[data-id="${id}"]`);
  if (now) box.scrollTop += now.getBoundingClientRect().top - box.getBoundingClientRect().top - offset;
  updateBar();
}
function setReading(on) {
  S.reading = on;
  S.readOpen = new Set();   // 入るたびに、自分の発言はまたたたんだ状態から
  keepReadingPosition(() => {
    document.body.classList.toggle('reading', on);
    render();
    $('#btnReadExit').hidden = !on;
    if (on) document.activeElement?.blur?.();
  });
}
$('#btnRead').addEventListener('click', () => setReading(true));
$('#btnReadExit').addEventListener('click', () => setReading(false));

// ---------- 入力欄：書いていないときは1行に縮める ----------
const composer = $('#composer');
let idleTimer = 0;
let pressing = false;
function updateIdle() {
  const active = composer.contains(document.activeElement) || composer.classList.contains('tall') || pressing;
  if (composer.classList.contains('idle') === !active) return;
  keepReadingPosition(() => composer.classList.toggle('idle', !active));
}
composer.addEventListener('focusin', () => { clearTimeout(idleTimer); updateIdle(); });
composer.addEventListener('focusout', () => { clearTimeout(idleTimer); idleTimer = setTimeout(updateIdle, 250); });
// ボタンを押している途中で縮むと押し損ねるので、押している間は縮めない
composer.addEventListener('pointerdown', () => { pressing = true; });
document.addEventListener('pointerup', () => { if (pressing) setTimeout(() => { pressing = false; updateIdle(); }, 350); });
document.addEventListener('pointercancel', () => { if (pressing) setTimeout(() => { pressing = false; updateIdle(); }, 350); });
composer.classList.add('idle');

$('#btnImages').addEventListener('click', () => {
  S.settings.showImages = !S.settings.showImages;
  saveSettings();
  render();
  toast(S.settings.showImages ? '画像を表示します' : '画像を隠します');
});
$('#chatTitle').addEventListener('click', openChatMenu);
$('#backdrop').addEventListener('click', closePanels);
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closePanels));
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.tab; S.openCard = null; S.charPage = null; renderSettings(); }));

// 全画面の編集画面で打っている途中の文章も、アプリを裏に回したらすぐ反映する
function flushEditor() {
  const st = editorState;
  if (!st?.onInput) return;
  clearTimeout(st.timer);
  st.onInput($('#edText').value);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { flushEditor(); flushSaves(); saveDraft(); } });
window.addEventListener('pagehide', () => { flushEditor(); flushSaves(); saveDraft(); });
// iPhoneではキーボードが出ても画面の高さが変わらず、入力欄が宙に浮いたり隠れたりする。
// 実際に見えている範囲（visualViewport）に合わせて、画面全体の位置と高さを合わせ直す。
// キーボードの上に余白が必要な機種のために、歯車 →「表示」で手動の余白（kbGap）も足せる（「自動」は余白なし）。
let fullHeight = 0;
let lastWidth = 0;
function fitViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  if (vv.width !== lastWidth) { lastWidth = vv.width; fullHeight = 0; }   // 向きが変わったら測り直す
  fullHeight = Math.max(fullHeight, vv.height);
  const keyboard = fullHeight - vv.height > 120;
  const pref = S.settings.ui.kbGap;
  const gap = !keyboard || pref === 'auto' || pref == null ? 0 : Number(pref) || 0;
  const box = $('#messages');
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const root = document.documentElement.style;
  root.setProperty('--vh', `${vv.height - gap}px`);
  root.setProperty('--vt', `${vv.offsetTop}px`);
  root.setProperty('--vb', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + gap}px`);
  if (stick) scrollBottom();
  updateBar();
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fitViewport);
  window.visualViewport.addEventListener('scroll', fitViewport);
  fitViewport();
}

navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
// 通信の途中で覚えたプロジェクト番号を、設定の接続先にも保存する（要約・翻訳などは接続先の写しで送るため）
onProjectLearned((used) => {
  const real = S.settings.connections.find((c) => c.id === used.id);
  if (!real || keyTag(real.apiKey) !== used.projectFor) return;
  Object.assign(real, { project: used.project, projectFor: used.projectFor, projectSrc: used.projectSrc });
  saveSettings();
});
// 返事の中に出てきた「語_句」のような区切り表記を、次回以降も同じ表記で揃えるため辞書へ自動追加する
onMaskLearned((found) => {
  if (S.settings.masksOn === false || S.settings.autoLearnMasks === false) return;
  const list = (S.settings.masks ||= []);
  let added = 0;
  for (const p of found) {
    if (list.some((x) => x.from?.trim() === p.from || x.to?.trim() === p.to)) continue;
    list.push({ id: uid(), from: p.from, to: p.to, on: true });
    added++;
  }
  if (!added) return;
  applyMasks();
  saveSettings();
});

const art = initArt({ $, h, S, db, streamChat, show, toast, activeConn, heroOf, chatPeople, guestsOf, pathTo, saveSettings, modelLabel, field, tapToEdit, uid, bound, icon });
// 抜き書きの「元の返事へ」：そのチャットを開き、その返事が見える枝に切り替えて、そこまで送る
async function goToMessage(chat, msgId) {
  if (S.chat !== chat) await openChat(chat);
  closePanels();
  if (!S.msgs.get(msgId)) { toast('元の返事は消えています'); return; }
  if (!pathTo(S.chat.leafId).some((m) => m.id === msgId)) { S.chat.leafId = deepest(msgId); await saveChat(); }
  const path = pathTo(S.chat.leafId);
  S.showCount = Math.max(S.showCount || PAGE, path.length - path.findIndex((m) => m.id === msgId));
  render();
  $(`#messages .msg[data-id="${msgId}"]`)?.scrollIntoView({ block: 'start' });
  updateBar();
}
const deferred = initDeferred({ h, S, db, toast, saveChat, saveSettings, render, scrollBottom, keepReadingPosition });
const snips = initSnips({ $, h, S, db, show, toast, uid, openEditor, closePanels, goTo: goToMessage, afterInput: () => $('#input').dispatchEvent(new Event('input')) });
const phone = initPhone({ $, h, icon, ICONS, S, db, streamChat, uid, pathTo, chatChars, heroOf, buildSystem, summaryCut, apiMessage, activeConn, modelLabel, show, closePanels, toast, stamp });
loadAll().catch(showFatal);

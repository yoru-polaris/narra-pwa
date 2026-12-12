// 遅延ティアで送った返事の、順番待ちと受け取り。
// - 送ると、返事の場所に「順番待ち」を出す（m.deferred に番号などを持つ）。送り終えたら、ほかの操作はふつうにできる
// - 待っている返事の一覧は settings.deferredPending に持ち、アプリを閉じても忘れない
// - 30秒ごと（と、アプリを開き直したとき）に様子を見に行き、できていたら返事として出す
// - 待っている間は取り消せる（順番待ちのうちなら料金はかからない）

import { deferredCreate, deferredGet, deferredCancel, deferredResult } from './api.js';

const WAITING = new Set(['sending', 'queued', 'in_progress']);
const STATUS_JA = { sending: '送っています', queued: '順番待ち', in_progress: '作っています' };
const POLL_MS = 30000;

export function initDeferred(x) {
  const { h, S, db, toast } = x;
  const pending = () => (S.settings.deferredPending ||= []);
  const connOf = (m) => S.settings.connections.find((c) => c.id === m.deferred?.connId);
  const chatOf = (id) => S.chats.find((c) => c.id === id) || (S.chat?.id === id ? S.chat : null);
  const saveChatOf = async (chat) => { if (!chat) return; if (S.chat === chat) await x.saveChat(); else await db.put('chats', chat); };
  const drop = async (msgId) => {
    S.settings.deferredPending = pending().filter((p) => p.msgId !== msgId);
    await x.saveSettings();
  };
  // 今開いているチャットなら描き直す（読んでいる位置は動かさない）
  const refresh = (m) => { if (S.chat?.id === m.chatId) x.keepReadingPosition(() => x.render()); };

  // ---------- 送る ----------
  // generate() から呼ばれる。m は作りかけの返事（まだ保存していない）
  async function start({ conn, chat, msgs, m, parentId, prevLeaf, system, messages, mine }) {
    m.deferred = { status: 'sending', connId: conn.id, at: Date.now() };
    msgs.set(m.id, m);
    chat.leafId = m.id;
    S.error = '';
    S.busy = true;
    x.render();
    x.scrollBottom();
    try {
      const r = await deferredCreate(conn, { system, messages });
      if (!r.id) throw new Error('順番待ちの番号が返ってきませんでした。');
      Object.assign(m.deferred, { id: r.id, status: r.status || 'queued', flat: r.flat });
      await db.put('messages', m);
      pending().push({ chatId: chat.id, msgId: m.id });
      await x.saveSettings();
      await saveChatOf(chat);
      toast(r.flat ? '遅延ティアに送りました（会話を1つの文章にまとめて送りました）' : '遅延ティアに送りました。できたらここに出ます');
    } catch (e) {
      msgs.delete(m.id);
      if (chat.leafId === m.id) chat.leafId = prevLeaf && msgs.has(prevLeaf) ? prevLeaf : parentId;
      if (mine()) S.error = `遅延ティアに送れませんでした。\n${e.message}`;
    }
    if (mine()) { S.busy = false; S.gen = null; }
    x.render();
    schedule();
  }

  // ---------- 様子を見る ----------
  let timer = 0;
  let polling = false;
  function schedule(delay = POLL_MS) {
    clearTimeout(timer);
    if (pending().length) timer = setTimeout(pollAll, delay);
  }

  async function messageOf(p) {
    const here = S.chat?.id === p.chatId && S.msgs.get(p.msgId);
    if (here) return here;
    return (await db.messagesOf(p.chatId)).find((k) => k.id === p.msgId) || null;
  }

  async function pollOne(p) {
    const m = await messageOf(p);
    if (!m || m.deletedAt || !m.deferred?.id) { await drop(p.msgId); return; }
    const conn = connOf(m);
    if (!conn) { await finish(m, { status: 'failed', error: '送った接続先が見つかりません（削除された可能性があります）。' }); return; }
    let data;
    try {
      data = await deferredGet(conn, m.deferred.id);
    } catch (e) {
      // 見つからない（7日を過ぎた・削除された）ときは終わりにする。通信の失敗などは、次の機会にまた見に行く
      if (e.status === 404) { await finish(m, { status: 'failed', error: '順番待ちの記録が見つかりませんでした（7日を過ぎたか、削除されています）。' }); return; }
      m.deferred.lastError = e.message.split('\n')[0];
      m.deferred.polledAt = Date.now();
      refresh(m);
      return;
    }
    const r = deferredResult(data);
    if (WAITING.has(r.status)) {
      Object.assign(m.deferred, { status: r.status, polledAt: Date.now() });
      delete m.deferred.lastError;
      await db.put('messages', m);
      refresh(m);
      return;
    }
    await finish(m, r);
  }

  async function pollAll() {
    if (polling) return;
    polling = true;
    try {
      for (const p of [...pending()]) await pollOne(p);
    } finally {
      polling = false;
      schedule();
    }
  }

  // ---------- 受け取る ----------
  async function finish(m, r) {
    const waited = Math.max(1, Math.round((Date.now() - m.deferred.at) / 60000));
    const notes = {
      incomplete: '最大出力トークンなどで、途中で終わりました。',
      requires_continuation: '長すぎて途中で止まりました。続きは「続き」で頼めます。',
      cancelled: '取り消されました。',
      failed: `失敗しました。${r.error || ''}`.trim(),
    };
    m.text = r.text || '';
    if (r.thought) m.thought = r.thought;
    if (r.usage && (r.usage.in || r.usage.out)) m.usage = r.usage;
    const note = [notes[r.status], `遅延ティア（${waited}分待ち）`].filter(Boolean).join('　');
    m.notice = note;
    m.deferredDone = { id: m.deferred.id, status: r.status, minutes: waited };
    delete m.deferred;
    await db.put('messages', m);
    await drop(m.id);
    const chat = chatOf(m.chatId);
    if (chat) { chat.updatedAt = Date.now(); await saveChatOf(chat); }
    refresh(m);
    toast(r.status === 'completed' || r.status === 'incomplete' || r.status === 'requires_continuation'
      ? `返事が届きました：${chat?.title || '無題'}（${waited}分）`
      : `遅延ティアの返事は届きませんでした：${chat?.title || '無題'}`);
  }

  // ---------- 取り消す ----------
  async function cancel(m) {
    if (!confirm('この返事の順番待ちを取り消しますか？\n順番待ちのうちなら料金はかかりません（作り始めていた分は請求されます）。')) return;
    const conn = connOf(m);
    if (conn && m.deferred?.id) {
      try {
        await deferredCancel(conn, m.deferred.id);
      } catch (e) {
        if (e.status !== 409) { alert(`取り消せませんでした。\n${e.message}`); return; }
        // 409：もう終わっている。次に様子を見たときに受け取る
        toast('もうできあがっていました。受け取ります');
        await pollOne({ chatId: m.chatId, msgId: m.id });
        return;
      }
    }
    await drop(m.id);
    await db.del('messages', m.id);
    if (S.chat?.id === m.chatId) {
      S.msgs.delete(m.id);
      if (S.chat.leafId === m.id) S.chat.leafId = m.parentId;
      await x.saveChat();
      x.render();
    } else {
      const chat = chatOf(m.chatId);
      if (chat?.leafId === m.id) { chat.leafId = m.parentId; await db.put('chats', chat); }
    }
    toast('取り消しました');
  }

  // ---------- 表示 ----------
  // 返事の吹き出しの中身（待っている間）
  function view(m) {
    const d = m.deferred;
    const mins = Math.floor((Date.now() - d.at) / 60000);
    const checked = d.polledAt ? new Date(d.polledAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '';
    return h('div', { class: 'deferbox' },
      h('div', { class: 'dtitle', text: `⏳ 遅延ティア：${STATUS_JA[d.status] || d.status}…` }),
      h('div', { class: 'hint', text: [`送ってから ${mins < 1 ? '1分以内' : `${mins}分`}`, checked && `最後に確かめた ${checked}`, d.flat && '会話を1つの文章にまとめて送りました'].filter(Boolean).join('・') }),
      d.lastError && h('div', { class: 'hint', text: `※ 確かめられませんでした：${d.lastError}（あとでまた確かめます）` }),
      d.status !== 'sending' && h('div', { class: 'btnrow' },
        h('button', { text: '今すぐ確かめる', onclick: async (e) => { e.stopPropagation(); e.target.disabled = true; await pollOne({ chatId: m.chatId, msgId: m.id }); } }),
        h('button', { class: 'danger', text: '取り消す', onclick: (e) => { e.stopPropagation(); cancel(m); } })));
  }

  const isWaiting = (m) => !!m?.deferred;

  // アプリを開き直したときなどに、すぐ様子を見に行く
  document.addEventListener('visibilitychange', () => { if (!document.hidden && pending().length) schedule(1500); });

  return { start, schedule, pollAll, view, isWaiting, cancel };
}

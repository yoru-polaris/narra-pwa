// 抜き書き：返事の中の「おっ」と思った一文を残しておく。
// 返事を一文ずつのボタンに分けて並べ、押した文をチャットの snips に写して保存する（元の枝を消しても残る）。
// 残した文は、コピー・入力欄に入れる・「今回の話」に足す・元の返事へ飛ぶ、ができる。

// 文章を一文ずつに分ける（。！？で区切り、閉じかっこは前の文に付ける。改行でも区切る）。後読みの正規表現は使わない。
export function sentences(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const parts = line.match(/[^。！？!?]+(?:[。！？!?]+[」』）)"”]*)?|[。！？!?]+[」』）)"”]*/g) || [];
    for (const p of parts) {
      const t = p.trim();
      if (t) out.push(t);
    }
  }
  return out;
}

export function initSnips(x) {
  const { $, h, S, db, show, toast, uid } = x;
  const saveChat = (chat) => (S.chats.includes(chat) ? db.put('chats', chat) : null);
  const snipsOf = (chat) => (chat.snips ||= []);

  // 返事を一文ずつ並べて、押した文を残す
  function openPicker(m) {
    const chat = S.chat;
    const list = sentences(m.text);
    const draw = () => {
      const have = snipsOf(chat).filter((s) => s.msgId === m.id);
      $('#sheetTitle').textContent = '抜き書き';
      $('#sheetBody').replaceChildren(...[
        h('p', { class: 'hint', text: '残したい文を押してください（いくつでも）。もう一度押すと外れます。残した文は、チャット名 →「抜き書き」で見られます。元の返事を消しても残ります。' }),
        ...list.map((t) => {
          const on = have.find((s) => s.text === t);
          return h('button', { class: `snippick ${on ? 'on' : ''}`, text: t, onclick: async () => {
            if (on) chat.snips = snipsOf(chat).filter((s) => s !== on);
            else snipsOf(chat).push({ id: uid(), text: t, msgId: m.id, at: Date.now() });
            await saveChat(chat);
            if (!on) toast('残しました');
            draw();
          } });
        }),
        !list.length && h('p', { class: 'hint', text: 'この返事には文がありません。' }),
        h('div', { class: 'btnrow' }, h('button', { text: `抜き書きを見る（${snipsOf(chat).length}件）`, onclick: () => openList(false) })),
      ].filter(Boolean));
    };
    draw();
    show('#sheet', 'snips');
  }

  // 残した文の一覧。all なら、すべてのチャットの分
  function openList(all) {
    const draw = () => {
      const chats = all ? S.chats : [S.chat];
      const items = chats.flatMap((c) => (c.snips || []).map((s) => ({ s, c }))).sort((a, b) => b.s.at - a.s.at);
      $('#sheetTitle').textContent = '抜き書き';
      $('#sheetBody').replaceChildren(...[
        h('div', { class: 'kindseg' },
          h('button', { class: all ? '' : 'on', text: 'このチャット', onclick: () => { all = false; draw(); } }),
          h('button', { class: all ? 'on' : '', text: 'すべてのチャット', onclick: () => { all = true; draw(); } })),
        ...items.map(({ s, c }) => h('div', { class: 'card snipcard' },
          h('div', { class: 'sniptext', text: s.text }),
          h('div', { class: 'hint', text: [all && `「${c.title || '無題'}」`, new Date(s.at).toLocaleDateString('ja-JP')].filter(Boolean).join('　') }),
          h('div', { class: 'btnrow' },
            h('button', { text: 'コピー', onclick: () => navigator.clipboard.writeText(s.text).then(() => toast('コピーしました')) }),
            c === S.chat && h('button', { text: '入力欄に入れる', onclick: () => {
              const input = $('#input');
              input.value = [input.value.trimEnd(), s.text].filter(Boolean).join('\n');
              x.afterInput();
              x.closePanels();
            } }),
            h('button', { text: '今回の話に足す', onclick: async () => {
              const chat = S.chat;
              chat.note = [chat.note?.trimEnd(), `・${s.text}`].filter(Boolean).join('\n');
              await saveChat(chat);
              toast('このチャットの「今回の話」に足しました（毎回AIに読ませます）');
            } }),
            h('button', { text: '元の返事へ', onclick: () => x.goTo(c, s.msgId) }),
            h('button', { text: '直す', onclick: () => x.openEditor({ title: '抜き書きを直す', value: s.text, done: { label: '保存', fn: async (v) => { if (v.trim()) { s.text = v.trim(); await saveChat(c); } openList(all); } } }) }),
            h('button', { class: 'danger', text: '消す', onclick: async () => { c.snips = c.snips.filter((k) => k !== s); await saveChat(c); draw(); } })))),
        !items.length && h('p', { class: 'hint', text: '残した文はまだありません。返事の「…」→「抜き書き」から残せます。' }),
      ].filter(Boolean));
    };
    draw();
    show('#sheet', 'snips');
  }

  return { openPicker, openList, snipsOf };
}

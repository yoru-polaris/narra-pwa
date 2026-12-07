// 絵の指示（画像生成AI用のプロンプト）を作る。PixAI や SDXL に貼り付けて使う。
// - カードの「絵用の見た目」（英語のタグと日本語訳）を、カードの設定からAIに下書きさせる
// - キャラ単体・この場面・本編にない場面の3通りで、構図を変えた案をいくつか作らせる
// 画像そのものはここでは作らない（コピーして貼る）。

export const ART_DEFAULTS = {
  connId: '', model: '', style: 'phrase',
  prefix: 'masterpiece, best quality, highly detailed',
  negative: 'lowres, worst quality, bad anatomy, bad hands, extra fingers, missing fingers, extra limbs, deformed, text, watermark, signature, blurry',
};

// 選んで足せる見本（PixAI でよく使われる言い方）
export const COMPOSITIONS = [
  ['', 'おまかせ'],
  ['close-up portrait, face filling the frame', '顔アップ'],
  ['upper body', '上半身'],
  ['cowboy shot', '太ももから上'],
  ['full body, centered composition, negative space', '全身・余白あり'],
  ['high angle, looking down at the subject', '上から見下ろす'],
  ['low angle, looking up at the subject', '下から見上げる'],
  ['leaning close toward the camera, intimate perspective, direct gaze', '顔を近づける'],
  ['from behind, looking back over shoulder', '振り返り'],
];
export const BACKGROUNDS = [
  ['', 'おまかせ'],
  ['simple background, white background', 'シンプル（アイコン向け）'],
  ['autumn foliage, red maple leaves, tree-lined path', '紅葉の並木道'],
  ['rainy city street, wet pavement, soft reflections', '雨の街角'],
  ['snowy window, cozy interior, soft winter daylight', '冬の窓辺'],
  ['winter illuminations, blurred warm lights, evening street', 'イルミネーション'],
  ['night, moonlight, dark atmosphere', '夜・月明かり'],
  ['indoors, bedroom, dim warm lighting', '室内・薄暗い寝室'],
];

const STYLE_RULE = {
  phrase: '英語の短い句をカンマで区切って書く（例: close-up portrait, face filling the frame, ash blonde hair, soft smile）。',
  tags: 'Danbooru 形式のタグをカンマで区切って書く（例: 1boy, solo, white hair, grey eyes, earrings, smile, upper body）。',
};

const LOOK_PROMPT = (style) => `あなたは画像生成AI（PixAI や Stable Diffusion XL のアニメ系モデル）向けに、キャラクターの「見た目」を書く係です。
渡されるキャラクターの設定を読み、絵を描くときに毎回そのまま使う「見た目」を作ってください。

- ${STYLE_RULE[style] || STYLE_RULE.phrase}
- 入れるもの：性別と年齢感（成人なら adult man / adult woman など、大人であることが分かる言い方）、髪型、髪の長さ、髪色、目の色、顔立ち、体格、肌、いつもの服装、アクセサリー、傷やほくろなどの特徴。
- 入れないもの：表情、ポーズ、構図、背景、品質の言葉（毎回変えるため）。
- 設定に書かれていない見た目は、性格や立場から自然なものを補ってよい。補った項目は、日本語訳の最後に「（補ったもの：…）」と書く。
- 次の JSON だけを出力する。前置きやコードブロックの記号は書かない。
{"tags": "英語の見た目", "ja": "tags の日本語訳（同じ順に、読点で区切る）"}`;

const SCENE_PROMPT = (style, count) => `あなたは画像生成AI（PixAI や Stable Diffusion XL のアニメ系モデル）用のプロンプトを書く係です。
渡される「人物」と「描きたいもの」から、絵のプロンプトを${count}案作ってください。

- ${STYLE_RULE[style] || STYLE_RULE.phrase}
- 先頭に人数（1boy, 1girl, 2boys, 1boy 1girl, solo など）。
- 人物ごとに、渡された「見た目」をそのまま、言い換えずに入れる。見た目がない人物は、設定から見た目を考えて入れる。
- そのあとに、表情、ポーズ、二人の位置関係、服装の状態、背景、光、雰囲気を具体的に。
- 「希望」に構図や背景の指定があれば、その言い方をそのまま使う。
- 品質の言葉（masterpiece など）は書かない（アプリが足す）。
- 案ごとに、構図か雰囲気をはっきり変える。
- 場面の内容を和らげたり、勝手に変えたりしない。
- 次の JSON だけを出力する。前置きやコードブロックの記号は書かない。
{"variants": [{"title": "日本語の短い名前", "ja": "どんな絵か（日本語で2〜3文）", "positive": "プロンプト", "negative": "この絵だけで足したいネガティブ（なければ空）"}]}`;

// AIの返事から JSON を取り出す（前後に余計な文字やコードブロックが付いていても読む）
export function parseLooseJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new SyntaxError('JSON がありません');
  return JSON.parse(s.slice(a, b + 1));
}

export function initArt(x) {
  const { $, h, S, db, streamChat, show, toast } = x;
  // 設定は同じオブジェクトを使い続ける（画面で書き換えた値が、次の呼び出しで消えないように）
  const cfg = () => {
    const c = (S.settings.art ||= {});
    for (const [k, v] of Object.entries(ART_DEFAULTS)) if (c[k] === undefined) c[k] = v;
    return c;
  };

  function artConn() {
    const c = cfg();
    const base = S.settings.connections.find((k) => k.id === c.connId) || x.activeConn();
    return base && { ...base, model: (c.connId && c.model) || base.model, tailUser: '', tailModel: '' };
  }

  async function ask(purpose, system, text, onText) {
    let out = '';
    for await (const ev of streamChat(artConn(), { purpose, system, json: true, messages: [{ role: 'user', text }] })) {
      if (ev.text) { out += ev.text; onText?.(out); }
      if (ev.notice && !out) throw new Error(ev.notice);
    }
    if (!out.trim()) throw new Error('返事が空でした。');
    return parseLooseJson(out);
  }

  const cardText = (c) => [`名前：${c.name}`, c.core && `【設定】\n${c.core}`, c.detail && `【詳細】\n${c.detail}`, c.growth && `【これまでの変化】\n${c.growth}`].filter(Boolean).join('\n\n');

  // カードの設定から「絵用の見た目」を下書きする
  async function makeLook(c, btn, after) {
    if (!(c.core || c.detail || '').trim()) { alert('先にカードの設定を書いてください。'); return; }
    if ((c.lookTags || '').trim() && !confirm('今の「絵用の見た目」を、AIの下書きで置き換えますか？')) return;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '作っています…';
    try {
      const json = await ask('絵の見た目', LOOK_PROMPT(cfg().style), cardText(c));
      c.lookTags = String(json.tags || '').trim();
      c.lookJa = String(json.ja || '').trim();
      await db.put('chars', c);
      toast('絵用の見た目を作りました');
      after?.();
    } catch (e) {
      alert(`作れませんでした。\n${e instanceof SyntaxError ? 'AIの返事が決まった形になっていませんでした。もう一度試すか、「絵の指示に使うモデル」を変えてみてください。' : e.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  const personBlock = (c, name = c.name) => (c.lookTags?.trim()
    ? `## ${name}\n見た目：${c.lookTags.trim()}`
    : `## ${name}\n（見た目はまだありません。次の設定から考えてください）\n${(c.core || '').slice(0, 600)}`);

  // 絵に出てくる人物：キャラ単体ならそのカード、場面ならこのチャットの人物
  function peopleFor(job) {
    if (job.mode === 'char') return personBlock(job.card);
    const chat = S.chat;
    const hero = x.heroOf(chat);
    const list = [
      hero?.card ? personBlock(hero.card) : hero && `## ${hero.name}\n（見た目はまだありません。次の設定から考えてください）\n${hero.text.slice(0, 600)}`,
      ...x.chatPeople(chat).map((c) => personBlock(c)),
      ...x.guestsOf(chat).map((g) => personBlock(g.card, g.name)),
    ].filter(Boolean);
    return list.join('\n\n') || '（人物のカードがありません。場面から考えてください）';
  }

  // 場面の本文：選んだメッセージまでの直近の流れ（番外は除く）
  function sceneText(m) {
    const path = x.pathTo(m.id).filter((k) => !k.side);
    const hero = x.heroOf(S.chat)?.name || '主人公';
    let text = '';
    for (let i = path.length - 1; i >= 0 && text.length < 6000; i--) {
      const k = path[i];
      text = `【${k.role === 'user' ? hero : '語り・相手役'}】\n${k.text}\n\n${text}`;
    }
    return text.trim();
  }

  // ---------- 作った絵の指示の履歴 ----------
  // 作るたびに残す（新しい順、最大 HISTORY_MAX 件）。設定の一部として保存・書き出しされる。
  // 品質の言葉やネガティブは作ったときのものを付けたまま残す（あとで設定を変えても、残した案は変わらない）。
  const HISTORY_MAX = 100;
  const history = () => (S.settings.artHistory ||= []);
  const targetOf = (job) => ({ mode: job.mode, cardId: job.card?.id || '', chatId: S.chat?.id || '', msgId: job.msg?.id || '' });
  const sameTarget = (e, t) => e.mode === t.mode && (t.mode === 'char' ? e.cardId === t.cardId : t.mode === 'scene' ? e.msgId === t.msgId : e.chatId === t.chatId);
  function remember(job, title, state) {
    const entry = { id: x.uid(), at: Date.now(), title, ...targetOf(job), comp: state.comp, bg: state.bg, wish: state.wish, variants: state.result };
    S.settings.artHistory = [entry, ...history()].slice(0, HISTORY_MAX);
    x.saveSettings();
  }

  const copyBtn = (label, text) => h('button', { text: label, onclick: () => navigator.clipboard.writeText(text).then(() => toast(`${label.replace('をコピー', '')}をコピーしました`)) });
  const variantCards = (variants) => h('div', { class: 'artresult' }, ...variants.map((v, i) => h('div', { class: 'card artcard' },
    h('strong', { text: `案${i + 1}　${v.title || ''}` }),
    v.ja && h('p', { class: 'hint', text: v.ja }),
    h('div', { class: 'artlabel', text: 'ポジティブ' }), h('pre', { class: 'artprompt', text: v.pos }),
    h('div', { class: 'artlabel', text: 'ネガティブ' }), h('pre', { class: 'artprompt', text: v.neg }),
    h('div', { class: 'btnrow' }, copyBtn('ポジティブをコピー', v.pos), copyBtn('ネガティブをコピー', v.neg),
      copyBtn('両方をまとめてコピー', `【ポジティブ】\n${v.pos}\n\n【ネガティブ】\n${v.neg}`)))));

  // 履歴の一覧。filter を渡すと、そのキャラ・場面の分だけ
  function openHistory(filter, back) {
    const list = history().filter((e) => !filter || sameTarget(e, filter));
    const stamp = (t) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const draw = () => {
      $('#sheetTitle').textContent = '作った絵の指示';
      $('#sheetBody').replaceChildren(...[
        back && h('div', { class: 'btnrow' }, h('button', { text: '‹ 戻る', onclick: back })),
        h('p', { class: 'hint', text: `作った案は、ここに${HISTORY_MAX}件まで残ります（古いものから消えます）。${filter ? 'このキャラ・場面の分だけを出しています。' : ''}` }),
        ...list.map((e) => h('details', { class: 'sec' },
          h('summary', {}, h('span', { class: 't', text: e.title }), h('small', { text: `${stamp(e.at)}${e.wish ? `　${e.wish.split('\n')[0].slice(0, 30)}` : ''}` })),
          variantCards(e.variants || []),
          h('div', { class: 'btnrow' }, h('button', { class: 'danger', text: 'この記録を消す', onclick: () => {
            S.settings.artHistory = history().filter((k) => k.id !== e.id);
            x.saveSettings();
            list.splice(list.indexOf(e), 1);
            draw();
          } })))),
        !list.length && h('p', { class: 'hint', text: 'まだありません。' }),
      ].filter(Boolean));
    };
    draw();
    show('#sheet', 'art');
  }

  // ---------- 絵の指示の画面 ----------
  // job: { mode: 'char' | 'scene' | 'free', card?, msg? }
  function openArt(job) {
    const state = { comp: '', bg: job.mode === 'char' ? 'simple background, white background' : '', wish: '', fix: '', result: null, busy: false };
    if (job.mode === 'char') state.comp = 'upper body';
    const title = { char: `${job.card?.name || ''}の絵`, scene: 'この場面を絵にする', free: '絵の指示を作る' }[job.mode];
    // 同じキャラ・同じ場面（自由な場面は同じチャット）で前に作った案があれば、その続きから開く
    const target = targetOf(job);
    const last = history().find((e) => sameTarget(e, target));
    if (last) Object.assign(state, { comp: last.comp ?? state.comp, bg: last.bg ?? state.bg, wish: last.wish || '', result: last.variants });
    const pastCount = () => history().filter((e) => sameTarget(e, target)).length;

    const chips = (list, key) => h('div', { class: 'chips' }, ...list.map(([value, label]) =>
      h('button', { class: state[key] === value ? 'on' : '', text: label, onclick: () => { state[key] = value; draw(); } })));
    const wish = h('textarea', { rows: 3, placeholder: job.mode === 'free' ? '描きたい場面を日本語で。\n例: レオが雨の中で傘を差し出している。少し照れている。' : 'ほかの希望（日本語でOK）。\n例: 少し照れた顔で、手元を大きく。' });
    wish.value = state.wish;
    x.tapToEdit(wish, (v) => { state.wish = v; });   // iPhone でキーボードに隠れないよう、全画面の編集画面で書く

    const settings = () => {
      const c = cfg();
      const models = { '': '本文と同じモデルを使う' };
      for (const k of S.settings.connections) for (const name of k.type === 'dummy' ? ['ダミーAI'] : k.models) models[`${k.id}|${name}`] = `${k.name} / ${name}`;
      const pick = h('select', {}, Object.entries(models).map(([value, text]) => h('option', { value, text })));
      pick.value = c.connId ? `${c.connId}|${c.model}` : '';
      if (pick.selectedIndex < 0) pick.value = '';
      pick.addEventListener('change', () => { [c.connId, c.model] = pick.value ? pick.value.split('|') : ['', '']; x.saveSettings(); });
      const style = h('select', {}, h('option', { value: 'phrase', text: '英語の短い句（PixAI の見本の書き方）' }), h('option', { value: 'tags', text: 'Danbooru 形式のタグ（1boy, white hair…）' }));
      style.value = c.style;
      style.addEventListener('change', () => { c.style = style.value; x.saveSettings(); });
      const text = (key, rows) => {
        const el = h('textarea', { rows, value: c[key] });
        x.tapToEdit(el, (v) => { c[key] = v.trim(); x.saveSettings(); });
        return el;
      };
      return h('details', { class: 'sec' }, h('summary', {}, h('span', { class: 't', text: '絵の指示の設定' }), h('small', { text: `${c.style === 'tags' ? 'タグ' : '英語の句'}・${x.modelLabel(artConn())}` })),
        x.field('絵の指示に使うモデル', pick, '軽いモデル（flash-lite など）でも十分です。'),
        x.field('書き方', style, 'モデルによって通りやすい書き方が違います。うまくいかなければ切り替えてください。'),
        x.field('いつも先頭に付ける言葉（品質など）', text('prefix', 2)),
        x.field('いつものネガティブ', text('negative', 3)));
    };

    const resultEl = () => state.result && variantCards(state.result);

    const run = async () => {
      if (job.mode === 'free' && !state.wish.trim()) { alert('描きたい場面を書いてください。'); return; }
      state.busy = true;
      draw();
      const c = cfg();
      const want = [
        state.comp && `構図：${state.comp}`,
        state.bg && `背景：${state.bg}`,
        state.wish.trim() && `そのほか：${state.wish.trim()}`,
      ].filter(Boolean).join('\n') || 'おまかせ';
      try {
        const what = job.mode === 'scene' ? `次の場面の、いちばん絵になる瞬間。\n\n${sceneText(job.msg)}`
          : job.mode === 'char' ? 'このキャラクター1人の絵（立ち絵・アイコン向け）。' : '「希望」に書いた場面（本編にない場面でもよい）。';
        const prev = state.fix.trim() && state.result ? `\n\n# 前回の案\n${JSON.stringify(state.result.map(({ title, positive, negative }) => ({ title, positive, negative })))}\n\n# 直してほしいこと\n${state.fix.trim()}\n前回の案をもとに、直してほしいことを反映した案を作り直してください。` : '';
        const input = `# 人物\n${peopleFor(job)}\n\n# 描きたいもの\n${what}\n\n# 希望\n${want}${prev}`;
        const json = await ask('絵の指示', SCENE_PROMPT(c.style, 3), input);
        const list = Array.isArray(json.variants) ? json.variants : [];
        if (!list.length) throw new SyntaxError('案がありません');
        const join = (...xs) => xs.map((t) => String(t || '').trim()).filter(Boolean).join(', ');
        state.result = list.map((v) => ({ title: String(v.title || ''), ja: String(v.ja || ''), positive: String(v.positive || ''), negative: String(v.negative || ''), pos: join(c.prefix, v.positive), neg: join(c.negative, v.negative) }));
        remember(job, job.mode === 'free' ? (state.wish.trim().split('\n')[0].slice(0, 20) || title) : job.mode === 'scene' ? `場面：${(job.msg?.text || '').replace(/\s+/g, ' ').slice(0, 20)}` : title, state);
        state.fix = '';
        fix.value = '';
      } catch (e) {
        alert(`作れませんでした。\n${e instanceof SyntaxError ? 'AIの返事が決まった形になっていませんでした。もう一度試すか、「絵の指示の設定」でモデルを変えてみてください。' : e.message}`);
      }
      state.busy = false;
      draw();
    };

    const fix = h('textarea', { rows: 2, placeholder: '直したいこと。例: もっと暗い雰囲気で、引きの構図に。' });
    x.tapToEdit(fix, (v) => { state.fix = v; });

    function draw() {
      $('#sheetTitle').textContent = title;
      $('#sheetBody').replaceChildren(...[
        job.mode === 'char' && !job.card.lookTags?.trim() && h('p', { class: 'hint', text: 'このキャラにはまだ「絵用の見た目」がありません。カードの設定から考えますが、先にカードのページで「絵用の見た目」を作っておくと、毎回同じ見た目になりやすくなります。' }),
        job.mode === 'scene' && h('p', { class: 'hint', text: 'この場面までの流れと、このチャットの人物の「絵用の見た目」から作ります。' }),
        h('h3', { class: 'grouphead', text: '構図' }), chips(COMPOSITIONS, 'comp'),
        h('h3', { class: 'grouphead', text: '背景' }), chips(BACKGROUNDS, 'bg'),
        h('h3', { class: 'grouphead', text: job.mode === 'free' ? '描きたい場面' : 'ほかの希望' }), wish,
        h('div', { class: 'btnrow' }, h('button', { class: 'primary', disabled: state.busy, text: state.busy ? '作っています…' : state.result ? '同じ条件で作り直す' : '作る', onclick: run })),
        resultEl(),
        state.result && h('h3', { class: 'grouphead', text: '直して作り直す' }),
        state.result && fix,
        state.result && h('div', { class: 'btnrow' }, h('button', { disabled: state.busy, text: '直して作り直す', onclick: () => { if (!state.fix.trim()) { alert('直したいことを書いてください。'); return; } run(); } })),
        h('div', { class: 'btnrow' }, h('button', { text: `作った絵の指示の履歴${pastCount() ? `（ここで作った分 ${pastCount()}件）` : ''}`, onclick: () => openHistory(null, draw2) })),
        settings(),
      ].filter(Boolean));
    }
    function draw2() { draw(); show('#sheet', 'art'); }
    draw();
    show('#sheet', 'art');
  }

  return { openArt, makeLook, artConn, openHistory };
}

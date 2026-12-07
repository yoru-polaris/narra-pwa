// 絵の指示（画像生成AI用のプロンプト）を作る。PixAI や SDXL に貼り付けて使う。
//
// このボタンは物語の要約ではなく、「物語も設定も知らない画像モデル」に向けた仕様書を書かせる機能。
// - 物語用のシステムプロンプトは使わず、プロンプト生成専用の決まりで送る（物語の文体を引きずらない）
// - 送るのは、選んだ場面と、その直前の少しだけ。ユーザーの補足を最優先にする
// - キャラの見た目は本文から毎回推し量らず、カードの「絵用の見た目」（項目ごとの登録）を正とする
// - まず「場面の中身」（人数・服装・ポーズ・接触・視線・レーティングなど）を表で見せ、直せるようにしてからタグを使う
// - 書式と再現性を優先して、温度は低め（初期値 0.3）
// - レーティングは場面ごとの属性として AI に判定させ、表示するだけ。アプリ側で分岐や絞り込みはしない
// 画像そのものはここでは作らない（コピーして貼る）。

export const ART_DEFAULTS = {
  connId: '', model: '', style: 'phrase', temperature: '0.3',
  prefix: 'masterpiece, best quality, highly detailed',
  negative: 'lowres, worst quality, bad anatomy, bad hands, extra fingers, missing fingers, extra limbs, deformed, text, watermark, signature, blurry',
};

// 「絵用の見た目」の項目
export const LOOK_FIELDS = [
  ['sex', '性別・年齢感', 'adult man, defined jawline, broad shoulders'],
  ['hair', '髪型・髪色（シルエット）', 'silver hair, messy medium hair, bangs over one eye'],
  ['eyes', '目', 'grey eyes, sharp eyes'],
  ['body', '体型', 'tall, slender, toned'],
  ['marks', '記号的な特徴（最大5つ）', 'ear piercings, mole under eye, scar on cheek'],
  ['outfit', 'いつもの服装', 'black shirt, silver necklace'],
];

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

// 場面の中身（表で見せて直せる項目）
export const SPEC_FIELDS = [
  ['people', '人数・画角'],
  ['location', '場所'],
  ['clothing', '服装'],
  ['pose', 'ポーズ・位置'],
  ['contact', '接触'],
  ['gaze', '視線'],
  ['expression', '表情'],
];
export const RATINGS = [['safe', 'safe（全年齢）'], ['sensitive', 'sensitive（きわどい）'], ['nsfw', 'nsfw（成人向け）']];

const STYLE_RULE = {
  phrase: '英語の短い句をカンマで区切って書く（例: close-up portrait, face filling the frame, ash blonde hair, soft smile）。',
  tags: 'Danbooru 形式のタグをカンマで区切って書く（例: 2boys, white hair, grey eyes, earrings, smile, upper body）。',
};

const LOOK_PROMPT = (style) => `あなたは画像生成AI（PixAI や Stable Diffusion XL のアニメ系モデル）向けに、キャラクターの「見た目」を登録する係です。
渡されるキャラクターの設定を読み、絵を描くときに毎回そのまま使う見た目を、項目ごとに英語で書いてください。

- ${STYLE_RULE[style] || STYLE_RULE.phrase}
- sex：性別と年齢感。必ず成人であることが分かる言い方（adult man / adult woman など）と、性別を固定する特徴（defined jawline, broad shoulders / soft jawline など）を入れる。
- hair：髪型のシルエット、長さ、髪色。
- eyes：目の色と形。
- body：体型。
- marks：一目で分かる記号的な特徴を最大5つ（ピアス、ほくろ、傷、眼鏡など）。
- outfit：いつもの服装。
- 名前（固有名詞）は書かない。表情・ポーズ・構図・背景・品質の言葉も書かない（毎回変えるため）。
- 設定に書かれていない見た目は、性格や立場から自然なものを補ってよい。補った項目は ja の最後に「（補ったもの：…）」と書く。
- 次の JSON だけを出力する。前置きやコードブロックの記号は書かない。
{"sex": "", "hair": "", "eyes": "", "body": "", "marks": "", "outfit": "", "ja": "全項目の日本語訳（項目の順に、読点で区切る）"}`;

const SPEC_PROMPT = (style) => `あなたは、物語担当のAIとは別の「画像生成AI用の仕様書」を書く係です。
読み手の画像モデル（PixAI・Stable Diffusion XL のアニメ系）は、物語もキャラ設定も前後関係も一切知りません。タグだけで場面を再現できることがゴールです。物語の文体や雰囲気を真似る必要はありません。

# 入力の優先順位
1. 「ユーザーの補足」（最優先。構図や背景の指定は、その言い方をそのまま使う）
2. 「描く場面」の本文
3. 「直前の流れ」（補助。場面の本文と食い違うときは本文に従う）
- 人物の見た目は、渡された「見た目」の登録をそのまま使う。本文から推し量って変えない。登録がない人物だけ、設定から考える。
- 固有名詞（人物名・地名）はタグに入れない。人物は役割で呼ぶ（sitting man, standing woman, the silver-haired man など）。

# まず scene_spec（場面の中身）を日本語で決める
- people：人数と、全員が画角に入るか。
- location：場所。
- clothing：一人ずつ、何を着ているか（裸ならそう書く）。
- pose：一人ずつの位置と動作、体位・ポーズ、位置関係。
- contact：誰の手（体のどこ）が、誰のどこに触れているか。なければ「なし」。
- gaze：一人ずつ、どこを見ているか。
- expression：一人ずつの表情。
- rating：場面の内容から safe / sensitive / nsfw のどれかを判定する。

# 次に positive（タグ）を書く
- ${STYLE_RULE[style] || STYLE_RULE.phrase}
- 順番：人数と画角 → 場所 → 各人物の位置と動作 → 行為・接触点 → 外見 → 表情 → 雰囲気。
- 人数と「全員が画角に入る」ことは、言い方を変えて3回入れる（例: 2boys, both in frame, two faces visible）。1人なら solo, single person, one face のように。
- 物語の上ではあたりまえの前提も全部書く：全員がいること、裸か何を着ているか、誰の手が誰のどこに触れているか、視線の向き。
- 心理は絵に描ける形に変える（興奮 → flushed face など／疲れ → eye bags, half-open eyes など）。beautiful や erotic atmosphere のような抽象的な言葉を単独で使わない。
- 性別は、positive の錨（adult man, defined jawline など）と negative の両方で固定する。全員が成人として描かれるようにする。
- 同じ意味のタグを重ねない。特に気分の言葉（隈・重いまぶた・ハイライトのない目など）は、代表的な1〜2個に絞る。
- 品質の言葉（masterpiece など）は書かない（アプリが先頭に足す）。

# negative
- 品質だけでなく、構図（solo, close-up, out of frame, faceless など、場面に合わないもの）と、性別（女性の場面なら male などの逆側）を必ず含める。
- 品質の基本（lowres, bad anatomy など）は書かなくてよい（アプリが足す）。

# レーティング
- 原則は「場面の内容以上にも以下にもしない」こと。
- nsfw の場面では、行為や体の言葉を省いたり、ぼかして言い換えたりしない。
- safe / sensitive の場面では、性的なタグや裸を足さない。風呂・ベッド・着替えなど、絵が成人向けに寄りやすい場面では、negative に nsfw, nude などを入れる。

# aspect_ratio
- 推奨の縦横比を、理由が分かる短い日本語つきで書く（例: "2:3（縦長。上下に重なる構図のため）"、"3:2（横長。二人が横に並ぶため）"）。

# 「確定した場面の中身」が渡されたとき
- scene_spec はそれをそのまま使い（変えない）、それに合わせて positive と negative を書き直す。

次の JSON だけを出力する。前置きやコードブロックの記号は書かない。
{"scene_spec": {"people": "", "location": "", "clothing": "", "pose": "", "contact": "", "gaze": "", "expression": "", "rating": "safe"}, "positive": "", "negative": "", "aspect_ratio": "", "memo": "気をつける点（日本語で短く。なければ空）"}`;

// AIの返事から JSON を取り出す（前後に余計な文字やコードブロックが付いていても読む）
export function parseLooseJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new SyntaxError('JSON がありません');
  return JSON.parse(s.slice(a, b + 1));
}

// カンマ区切りをつなぎ、同じ言葉（大文字小文字・前後の空白の違いは同じとみなす）を1つにする
export function joinTags(...parts) {
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    for (const t of String(part || '').split(',')) {
      const v = t.trim();
      const key = v.toLowerCase();
      if (v && !seen.has(key)) { seen.add(key); out.push(v); }
    }
  }
  return out.join(', ');
}

// カードの「絵用の見た目」を1行にする（以前の書き方 lookTags も足す）
export const lookText = (c) => joinTags(...LOOK_FIELDS.map(([k]) => c.look?.[k]), c.lookTags);

export function initArt(x) {
  const { $, h, S, db, streamChat, show, toast } = x;
  // 設定は同じオブジェクトを使い続ける（画面で書き換えた値が、次の呼び出しで消えないように）
  const cfg = () => {
    const c = (S.settings.art ||= {});
    for (const [k, v] of Object.entries(ART_DEFAULTS)) if (c[k] === undefined) c[k] = v;
    return c;
  };

  // 絵の指示用の接続：物語とは別のモデルを選べ、温度は低め。末尾に足すダミーの指示も外す
  function artConn() {
    const c = cfg();
    const base = S.settings.connections.find((k) => k.id === c.connId) || x.activeConn();
    return base && { ...base, model: (c.connId && c.model) || base.model, temperature: c.temperature, tailUser: '', tailModel: '' };
  }

  async function ask(purpose, system, text) {
    let out = '';
    for await (const ev of streamChat(artConn(), { purpose, system, json: true, messages: [{ role: 'user', text }] })) {
      if (ev.text) out += ev.text;
      if (ev.notice && !out) throw new Error(ev.notice);
    }
    if (!out.trim()) throw new Error('返事が空でした。');
    return parseLooseJson(out);
  }
  const failed = (e) => alert(`作れませんでした。\n${e instanceof SyntaxError ? 'AIの返事が決まった形になっていませんでした。もう一度試すか、「絵の指示の設定」でモデルを変えてみてください。' : e.message}`);

  const cardText = (c) => [`名前：${c.name}`, c.core && `【設定】\n${c.core}`, c.detail && `【詳細】\n${c.detail}`, c.growth && `【これまでの変化】\n${c.growth}`].filter(Boolean).join('\n\n');

  // ---------- 絵用の見た目（カードのページの欄） ----------
  async function makeLook(c, btn, after) {
    if (!(c.core || c.detail || '').trim()) { alert('先にカードの設定を書いてください。'); return; }
    if (lookText(c) && !confirm('今の「絵用の見た目」を、AIの下書きで置き換えますか？')) return;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '作っています…';
    try {
      const json = await ask('絵の見た目', LOOK_PROMPT(cfg().style), cardText(c));
      c.look = Object.fromEntries(LOOK_FIELDS.map(([k]) => [k, String(json[k] || '').trim()]));
      c.lookJa = String(json.ja || '').trim();
      delete c.lookTags;   // 項目ごとの登録に置き換えたので、以前の1行は外す
      await db.put('chars', c);
      toast('絵用の見た目を作りました');
      after?.();
    } catch (e) {
      failed(e);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  // カードのページに置く欄の中身
  function lookEditor(c, save, rerender) {
    const look = (c.look ||= {});
    return [
      h('div', { class: 'hint', text: '画像生成AI（PixAI など）に渡す、このキャラの見た目の登録です。絵の指示を作るときは、本文から推し量らず、毎回ここをそのまま使います。名前は書かず、英語で書きます。AIとのチャットには送りません。' }),
      ...LOOK_FIELDS.map(([k, label, ph]) => x.field(label, x.bound(look, k, save, { type: 'text', placeholder: `例: ${ph}`, autocapitalize: 'off', autocorrect: 'off', spellcheck: false }))),
      c.lookTags?.trim() && x.field('以前の書き方（そのまま使われます）', x.bound(c, 'lookTags', save, { autocapitalize: 'off', spellcheck: false }, 'textarea')),
      x.field('日本語訳（メモ）', x.bound(c, 'lookJa', save, { placeholder: '例: 成人男性、銀髪、無造作なミディアム、灰色の目、細身、耳のピアス' }, 'textarea')),
      h('div', { class: 'btnrow' },
        h('button', { onclick: (e) => makeLook(c, e.currentTarget, rerender) }, x.icon('spark'), lookText(c) ? 'AIに作り直してもらう' : 'AIに作ってもらう'),
        h('button', { class: 'primary', text: 'このキャラの絵の指示を作る', onclick: () => openArt({ mode: 'char', card: c }) }),
        history().some((e) => e.mode === 'char' && e.cardId === c.id) && h('button', { text: 'このキャラの絵の指示の履歴', onclick: () => openHistory({ mode: 'char', cardId: c.id }) })),
    ].filter(Boolean);
  }
  const lookPreview = (c) => (c.lookJa?.trim() || lookText(c)).split('\n')[0].slice(0, 40);

  // ---------- 送る材料 ----------
  // 人物：名前は対応づけのためだけに渡し、タグには入れさせない
  const personBlock = (c, name = c.name) => {
    const look = lookText(c);
    return look
      ? `## ${name}（名前はタグに書かない）\n見た目の登録：${look}`
      : `## ${name}（名前はタグに書かない）\n見た目の登録なし。次の設定から考える：\n${(c.core || '').slice(0, 500)}`;
  };
  function peopleFor(job) {
    if (job.mode === 'char') return personBlock(job.card);
    const chat = S.chat;
    const hero = x.heroOf(chat);
    const list = [
      hero?.card ? personBlock(hero.card) : hero && `## ${hero.name}（名前はタグに書かない）\n見た目の登録なし。次の設定から考える：\n${hero.text.slice(0, 500)}`,
      ...x.chatPeople(chat).map((c) => personBlock(c)),
      ...x.guestsOf(chat).map((g) => personBlock(g.card, g.name)),
    ].filter(Boolean);
    return list.join('\n\n') || '（人物の登録がありません。場面から考える）';
  }

  // 描く場面：選んだ返事の本文（長すぎる分は切る）と、その直前の2件だけ（短く）
  function sceneParts(m) {
    const path = x.pathTo(m.id).filter((k) => !k.side);
    const hero = x.heroOf(S.chat)?.name || '主人公';
    const who = (k) => (k.role === 'user' ? hero : '語り・相手役');
    const before = path.slice(0, -1).slice(-2).map((k) => `【${who(k)}】${k.text.length > 500 ? `…${k.text.slice(-500)}` : k.text}`).join('\n\n');
    return { scene: m.text.slice(0, 3000), before };
  }

  // ---------- 作った絵の指示の履歴 ----------
  // 作るたびに残す（新しい順、最大 HISTORY_MAX 件）。設定の一部として保存・書き出しされる。
  // 品質の言葉やネガティブは作ったときのものを付けたまま残す（あとで設定を変えても、残した案は変わらない）。
  const HISTORY_MAX = 100;
  const history = () => (S.settings.artHistory ||= []);
  const targetOf = (job) => ({ mode: job.mode, cardId: job.card?.id || '', chatId: S.chat?.id || '', msgId: job.msg?.id || '' });
  const sameTarget = (e, t) => e.mode === t.mode && (t.mode === 'char' ? e.cardId === t.cardId : t.mode === 'scene' ? e.msgId === t.msgId : e.chatId === t.chatId);
  function remember(job, title, state) {
    const entry = { id: x.uid(), at: Date.now(), title, ...targetOf(job), comp: state.comp, bg: state.bg, wish: state.wish, result: structuredClone(state.result) };
    S.settings.artHistory = [entry, ...history()].slice(0, HISTORY_MAX);
    x.saveSettings();
  }

  const copyBtn = (label, text) => h('button', { text: label, onclick: () => navigator.clipboard.writeText(text).then(() => toast(`${label.replace('をコピー', '')}をコピーしました`)) });
  const both = (pos, neg) => `【ポジティブ】\n${pos}\n\n【ネガティブ】\n${neg}`;

  // タグの表示（コピーボタンつき）
  const tagsEl = (r) => h('div', { class: 'card artcard' },
    h('div', { class: 'artlabel', text: 'ポジティブ' }), h('pre', { class: 'artprompt', text: r.pos }),
    h('div', { class: 'artlabel', text: 'ネガティブ' }), h('pre', { class: 'artprompt', text: r.neg }),
    r.aspect && h('div', { class: 'artlabel', text: `おすすめの縦横比：${r.aspect}` }),
    r.memo && h('p', { class: 'hint', text: r.memo }),
    h('div', { class: 'btnrow' }, copyBtn('ポジティブをコピー', r.pos), copyBtn('ネガティブをコピー', r.neg), copyBtn('両方をまとめてコピー', both(r.pos, r.neg))));

  // 場面の中身を読むだけの表（履歴用）
  const specTable = (spec) => h('table', { class: 'spectable' }, h('tbody', {},
    ...SPEC_FIELDS.map(([k, label]) => h('tr', {}, h('th', { text: label }), h('td', { text: spec?.[k] || '' }))),
    h('tr', {}, h('th', { text: 'レーティング' }), h('td', { text: spec?.rating || '' }))));

  // 以前の形式（3案）の履歴も読めるようにする
  const oldVariants = (variants) => h('div', { class: 'artresult' }, ...variants.map((v, i) => h('div', { class: 'card artcard' },
    h('strong', { text: `案${i + 1}　${v.title || ''}` }),
    v.ja && h('p', { class: 'hint', text: v.ja }),
    h('div', { class: 'artlabel', text: 'ポジティブ' }), h('pre', { class: 'artprompt', text: v.pos }),
    h('div', { class: 'artlabel', text: 'ネガティブ' }), h('pre', { class: 'artprompt', text: v.neg }),
    h('div', { class: 'btnrow' }, copyBtn('ポジティブをコピー', v.pos), copyBtn('ネガティブをコピー', v.neg), copyBtn('両方をまとめてコピー', both(v.pos, v.neg))))));

  // 履歴の一覧。filter を渡すと、そのキャラ・場面の分だけ
  function openHistory(filter, back) {
    const list = history().filter((e) => !filter || sameTarget(e, filter));
    const stamp = (t) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const draw = () => {
      $('#sheetTitle').textContent = '作った絵の指示';
      $('#sheetBody').replaceChildren(...[
        back && h('div', { class: 'btnrow' }, h('button', { text: '‹ 戻る', onclick: back })),
        h('p', { class: 'hint', text: `作った指示は、ここに${HISTORY_MAX}件まで残ります（古いものから消えます）。${filter ? 'このキャラ・場面の分だけを出しています。' : ''}` }),
        ...list.map((e) => h('details', { class: 'sec' },
          h('summary', {}, h('span', { class: 't', text: e.title }), h('small', { text: `${stamp(e.at)}${e.result?.spec?.rating ? `　${e.result.spec.rating}` : ''}${e.wish ? `　${e.wish.split('\n')[0].slice(0, 30)}` : ''}` })),
          ...(e.result ? [specTable(e.result.spec), tagsEl(e.result)] : [oldVariants(e.variants || [])]),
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
    const state = { comp: '', bg: job.mode === 'char' ? 'simple background, white background' : '', wish: '', fix: '', result: null, edited: false, busy: false };
    if (job.mode === 'char') state.comp = 'upper body';
    const title = { char: `${job.card?.name || ''}の絵`, scene: 'この場面を絵にする', free: '絵の指示を作る' }[job.mode];
    // 同じキャラ・同じ場面（自由な場面は同じチャット）で前に作った指示があれば、その続きから開く
    const target = targetOf(job);
    const last = history().find((e) => sameTarget(e, target) && e.result);
    if (last) Object.assign(state, { comp: last.comp ?? state.comp, bg: last.bg ?? state.bg, wish: last.wish || '', result: structuredClone(last.result) });
    const pastCount = () => history().filter((e) => sameTarget(e, target)).length;

    const chips = (list, key) => h('div', { class: 'chips' }, ...list.map(([value, label]) =>
      h('button', { class: state[key] === value ? 'on' : '', text: label, onclick: () => { state[key] = value; draw(); } })));
    const wish = h('textarea', { rows: 3, placeholder: job.mode === 'free' ? '描きたい場面を日本語で。\n例: 二人が雨の中で傘を分け合っている。少し照れている。' : '補足（日本語でOK。いちばん優先されます）。\n例: 二人とも服を着たまま。手元を大きく。' });
    wish.value = state.wish;
    x.tapToEdit(wish, (v) => { state.wish = v; });   // iPhone でキーボードに隠れないよう、全画面の編集画面で書く
    const fix = h('textarea', { rows: 2, placeholder: '直したいこと。例: もっと暗い雰囲気で、引きの構図に。' });
    x.tapToEdit(fix, (v) => { state.fix = v; });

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
      const temp = h('input', { type: 'text', inputMode: 'decimal', value: c.temperature, placeholder: '空欄ならモデルの標準' });
      temp.addEventListener('change', () => { c.temperature = temp.value.trim(); x.saveSettings(); });
      const text = (key, rows) => {
        const el = h('textarea', { rows, value: c[key] });
        x.tapToEdit(el, (v) => { c[key] = v.trim(); x.saveSettings(); });
        return el;
      };
      return h('details', { class: 'sec' }, h('summary', {}, h('span', { class: 't', text: '絵の指示の設定' }), h('small', { text: `${c.style === 'tags' ? 'タグ' : '英語の句'}・温度${c.temperature || '標準'}・${x.modelLabel(artConn())}` })),
        x.field('絵の指示に使うモデル', pick, '軽いモデル（flash-lite など）でも十分です。'),
        x.field('温度', temp, '低いほど、書き方がそろって再現しやすくなります（初期値 0.3）。'),
        x.field('書き方', style, 'モデルによって通りやすい書き方が違います。うまくいかなければ切り替えてください。'),
        x.field('いつも先頭に付ける言葉（品質など）', text('prefix', 2)),
        x.field('いつものネガティブ', text('negative', 3)));
    };

    // 場面の中身の表（直せる）
    const specEditor = () => {
      const spec = state.result.spec;
      const input = (k) => {
        const el = h('textarea', { rows: 1, value: spec[k] || '' });
        x.tapToEdit(el, (v) => { if (v !== spec[k]) { spec[k] = v; state.edited = true; draw(); } });
        return el;
      };
      const rating = h('select', {}, ...RATINGS.map(([value, text]) => h('option', { value, text })));
      rating.value = spec.rating || 'safe';
      rating.addEventListener('change', () => { spec.rating = rating.value; state.edited = true; draw(); });
      return h('div', { class: 'card' },
        h('strong', { text: '場面の中身' }),
        h('p', { class: 'hint', text: '画像モデルは物語を知らないので、ここに書いたことだけが絵になります。違うところは押して直し、「直した中身でタグを作り直す」を押してください。' }),
        h('table', { class: 'spectable edit' }, h('tbody', {},
          ...SPEC_FIELDS.map(([k, label]) => h('tr', {}, h('th', { text: label }), h('td', {}, input(k)))),
          h('tr', {}, h('th', { text: 'レーティング' }), h('td', {}, rating)))),
        state.edited && h('div', { class: 'btnrow' }, h('button', { class: 'primary', disabled: state.busy, text: '直した中身でタグを作り直す', onclick: () => run('spec') })));
    };

    const run = async (how) => {
      if (job.mode === 'free' && !state.wish.trim()) { alert('描きたい場面を書いてください。'); return; }
      state.busy = true;
      draw();
      const c = cfg();
      try {
        const want = [state.comp && `構図：${state.comp}`, state.bg && `背景：${state.bg}`, state.wish.trim()].filter(Boolean).join('\n') || '（なし）';
        let what;
        if (job.mode === 'scene') {
          const { scene, before } = sceneParts(job.msg);
          what = `# 描く場面\n${scene}${before ? `\n\n# 直前の流れ（補助）\n${before}` : ''}`;
        } else if (job.mode === 'char') {
          what = '# 描くもの\nこの人物1人の絵（立ち絵・アイコン向け）。';
        } else {
          what = '# 描くもの\n「ユーザーの補足」に書かれた場面（本編にない場面でもよい）。';
        }
        const extra = how === 'spec' && state.result
          ? `\n\n# 確定した場面の中身（このまま使う）\n${JSON.stringify(state.result.spec)}`
          : how === 'fix' && state.result
            ? `\n\n# 前回の結果\n${JSON.stringify({ scene_spec: state.result.spec, positive: state.result.positive, negative: state.result.negative })}\n\n# 直してほしいこと\n${state.fix.trim()}`
            : '';
        const input = `# ユーザーの補足（最優先）\n${want}\n\n# 人物\n${peopleFor(job)}\n\n${what}${extra}`;
        const json = await ask('絵の指示', SPEC_PROMPT(c.style), input);
        const spec = json.scene_spec && typeof json.scene_spec === 'object' ? json.scene_spec : null;
        if (!spec || !String(json.positive || '').trim()) throw new SyntaxError('形が違います');
        const s2 = Object.fromEntries([...SPEC_FIELDS.map(([k]) => k), 'rating'].map((k) => [k, String(spec[k] ?? '')]));
        if (how === 'spec') Object.assign(s2, state.result.spec);   // 直した中身はそのまま残す
        state.result = {
          spec: s2,
          positive: String(json.positive || ''), negative: String(json.negative || ''),
          pos: joinTags(c.prefix, json.positive), neg: joinTags(c.negative, json.negative),
          aspect: String(json.aspect_ratio || ''), memo: String(json.memo || ''),
        };
        state.edited = false;
        if (how === 'fix') { state.fix = ''; fix.value = ''; }
        remember(job, job.mode === 'free' ? (state.wish.trim().split('\n')[0].slice(0, 20) || title) : job.mode === 'scene' ? `場面：${(job.msg?.text || '').replace(/\s+/g, ' ').slice(0, 20)}` : title, state);
      } catch (e) {
        failed(e);
      }
      state.busy = false;
      draw();
    };

    function draw() {
      $('#sheetTitle').textContent = title;
      $('#sheetBody').replaceChildren(...[
        job.mode === 'char' && !lookText(job.card) && h('p', { class: 'hint', text: 'このキャラにはまだ「絵用の見た目」の登録がありません。カードの設定から考えますが、先にカードのページで登録しておくと、毎回同じ見た目になりやすくなります。' }),
        job.mode === 'scene' && h('p', { class: 'hint', text: 'この返事の本文（と直前の少し）と、人物の「絵用の見た目」の登録から作ります。補足に書いたことがいちばん優先されます。' }),
        h('h3', { class: 'grouphead', text: '構図' }), chips(COMPOSITIONS, 'comp'),
        h('h3', { class: 'grouphead', text: '背景' }), chips(BACKGROUNDS, 'bg'),
        h('h3', { class: 'grouphead', text: job.mode === 'free' ? '描きたい場面' : '補足' }), wish,
        h('div', { class: 'btnrow' }, h('button', { class: 'primary', disabled: state.busy, text: state.busy ? '作っています…' : state.result ? 'はじめから作り直す' : '作る', onclick: () => run('new') })),
        state.result && specEditor(),
        state.result && h('div', { class: state.edited ? 'stale' : '' }, state.edited && h('p', { class: 'hint', text: '※ 場面の中身を直したので、下のタグは古いままです。' }), tagsEl(state.result)),
        state.result && h('h3', { class: 'grouphead', text: '直したいことを書いて作り直す' }),
        state.result && fix,
        state.result && h('div', { class: 'btnrow' }, h('button', { disabled: state.busy, text: '直して作り直す', onclick: () => { if (!state.fix.trim()) { alert('直したいことを書いてください。'); return; } run('fix'); } })),
        h('div', { class: 'btnrow' }, h('button', { text: `作った絵の指示の履歴${pastCount() ? `（ここで作った分 ${pastCount()}件）` : ''}`, onclick: () => openHistory(null, draw2) })),
        settings(),
      ].filter(Boolean));
    }
    function draw2() { draw(); show('#sheet', 'art'); }
    draw();
    show('#sheet', 'art');
  }

  return { openArt, makeLook, artConn, openHistory, lookEditor, lookPreview };
}
